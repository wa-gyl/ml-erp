"""Plan changes from locked store facts. Never accept a browser-supplied patch."""
import re
from datetime import date, datetime
from decimal import Decimal

from fastapi import HTTPException

from app.models.inventory import Warehouse
from app.models.integration import IntegrationSetting
from app.models.operations import Campaign, Daily, Position, Step, Store, Ticket
from app.models.orders import Order
from app.models.operations import Strategy
from app.services.strategy import Policy, references, COSTS, realized
from app.models.sku import Sku
from app.models.m1 import SkuCost
from app.services.pricing import Cost
from app.services import inventory, ledger, integration, products
from app.models.operations import LedgerEntry
from app.scope import scoped, scope
from app.services.integration import expired, read
from app.services.insights import BRT, NEXT, fulfillment


def lock_store(db):
    if not db.scalar(scoped(Store).with_for_update()):
        raise HTTPException(409, "请先初始化本地店铺")


def locked(db, model, key):
    row = db.scalar(scoped(model).filter_by(id=key).with_for_update())
    if not row:
        raise HTTPException(404, "记录不存在")
    return row


def require(ok, message="当前状态不允许此操作，请刷新后重试"):
    if not ok:
        raise HTTPException(409, message)


def campaign_patch(c, action, value):
    require(c.paused == (action == "恢复"))
    if action in ("暂停", "恢复"):
        return {"paused": action == "暂停"}
    if action == "调整目标 ROAS":
        require(re.fullmatch(r"[0-9]{1,10}(?:[.][0-9]{1,2})?", value) and Decimal(value) > 0,
                "请输入正数 ROAS，最多两位小数")
        return {"target_metric": "ROAS", "target_value": f"{Decimal(value):.2f}"}
    if action in ("改预算", "改售价", "补货", "改主图"):
        require(value.isascii() and value.isdigit() and len(value) <= 10, "请检查数字格式")
        value = int(value)
        if action != "改主图":
            require(value > 0)
    if action == "改预算":
        return {"budget": f"{Decimal(value) / 100:.2f}"}
    field = {"改售价": "price", "补货": "restock", "改主图": "photo", "改标题": "name"}.get(action)
    require(field)
    if field == "photo":
        require(value in (0, 1, 3, 6, 8, 9, 13, 14))
    elif field == "restock":
        require(value <= 999999)
        value += c.targeting.get("restock", 0)
    elif field == "name":
        require(value)
    return {"targeting": {**c.targeting, field: value}}


def order_patch(db, o, action, value, retry):
    require(o.number and (o.queue != 5 or action == "同步订单"))
    work = o.shipping_work or {}
    if action == "同步订单":
        return dict(shipping_work={**work, "sync": work.get("sync", 0) + 1})
    if o.queue == 6:
        require(action in ("恢复", "恢复待分配"))
        prev = db.scalar(scoped(Step).filter_by(order_id=o.id).where(Step.queue != 6)
                         .order_by(Step.id.desc()).limit(1))
        return dict(queue=prev.queue if prev and (action == "恢复" or work.get("wave")) else 0)
    if action == "搁置":
        return dict(queue=6)
    if action == "补地址":
        require(o.address_missing and value)
        return dict(address_missing=False, street=value)
    warehouse = o.warehouse_id
    if action == "分仓":
        w = db.scalar(scoped(Warehouse).filter_by(code=value))
        require(w and o.queue != 4 and not work.get("wave"), "请检查仓库和订单状态")
        warehouse = w.id
    pos = db.scalar(scoped(Position).filter_by(sku_id=o.sku_id, warehouse_id=warehouse).with_for_update())
    if action == "分仓":
        require(pos and pos.mapped, "仓库 SKU 未映射，请先配对")
        require(pos.available >= o.qty, "库存不足，请改仓")
        return dict(queue=7, warehouse_id=warehouse, task="WH-" + o.number[-8:], failure="", label_status=None)
    for insight in fulfillment(o, pos, datetime.now(BRT)):
        if insight.reasonCode == "ORDER_EXPIRING_OR_OVERDUE":
            continue
        if retry and insight.reasonCode in ("PUSH_FAILED", "INVOICE_FAILED", "LABEL_REJECTED"):
            continue
        raise HTTPException(409, insight.message)
    if action in ("生成波次", "拣货", "分拣", "组包"):
        require(o.queue == 2 and o.invoice_status == "已开票" and o.label_status == "已打印",
                "请选择已开票、已打印的待发货订单")
        stages = {"生成波次": (None, "待拣货"), "拣货": ("待拣货", "待分拣"),
                  "分拣": ("待分拣", "待组包"), "组包": ("待组包", "已组包")}
        start, end = stages[action]
        require(work.get("progress") == start, "波次步骤不匹配")
        require(action != "生成波次" or value.startswith("W-"), "请在波次拣货页生成波次")
        return dict(shipping_work={**work, "wave": work.get("wave", value), "progress": end})
    invoice = action in ("开票", "模拟开票失败", "开始上传", "模拟上传失败", "完成上传")
    printing = action in ("打印", "自动打单", "模拟打印失败", "打单")
    expected = "打单" if o.queue == 3 and o.label_status else NEXT[o.queue]
    if invoice:
        require(o.queue == 1, "订单不在开票队列")
    elif printing:
        require(o.queue in (2, 3), "请选择待打单或待发货订单")
        require(action != "打单" or (o.queue == 3 and o.label_status), "请先取面单")
    else:
        require(action == expected and o.queue != 0, "请先" + expected)
    auth = {"开票": ("invoice", "发票系统"), "打单": ("ml", "美客多"),
            "取面单": ("ml", "美客多"), "推仓": ("warehouse", "海外仓")}
    gate = "开票" if invoice else "打单" if printing else action
    if gate in auth:
        key, name = auth[gate]
        setting = db.scalar(scoped(IntegrationSetting).filter_by(key=key).with_for_update())
        require(setting and setting.status == "authorized" and not expired(read(setting)),
                "请先在设置里完成 " + name + " 授权")
    if invoice:
        require(locked(db, Sku, o.sku_id).ncm, "缺少人工确认的 NCM，请先完成税务复核")
        transitions = {
            "开票": ((None, "未开票", "待开票", "开票失败"), "开票中"),
            "模拟开票失败": (("开票中",), "开票失败"),
            "开始上传": (("开票中", "上传失败"), "上传中"),
            "模拟上传失败": (("上传中",), "上传失败"),
            "完成上传": (("上传中",), "已开票"),
        }
        allowed, status = transitions[action]
        require(o.invoice_status in allowed, "请按开票队列的当前步骤处理")
        return dict(queue=3 if status == "已开票" else 1, invoice_status=status,
                    failure=status if status.endswith("失败") else "")
    if printing or action in ("取面单", "发货"):
        require(o.invoice_status == "已开票", "请先开票")
    if printing:
        template = value or "热敏 100×150"
        require(template in ("热敏 100×150", "A4"), "请选择演示模板")
        failed = action == "模拟打印失败"
        return dict(queue=o.queue if failed else 2, label_status="失败" if failed else "已打印",
                    shipping_work={**work, "template": template, "prints": work.get("prints", 0)+1}, failure="")
    if action == "发货":
        require(not work.get("wave") or work.get("progress") == "已组包", "请先完成波次组包")
        require(o.label_status == "已打印", "请先打印面单")
    patch = {"推仓": dict(queue=3 if o.invoice_status == "已开票" else 1),
             "取面单": dict(label_status="已取面单"),
             "发货": dict(queue=4),
             "确认揽收": dict(queue=5)}[action]
    return dict(**patch, failure="")


def plan(db, kind, key, action, command):
    if kind == "ml_oauth":
        from app.services.oauth import plan as authorization_plan
        return authorization_plan(db, command)
    if kind == "shipping":
        rows, before, after = [], {}, {}
        for oid in command["ids"]:
            row, number, old, new = plan(db, "order", oid, action, command)
            rows.append(row)
            before[number], after[number] = old, new
        if action == "生成波次":
            require(len({r.warehouse_id for r in rows}) == 1, "波次不能跨仓库")
        return rows, f"{action} · {len(rows)} 单", before, after
    if kind == "pair":
        pos = locked(db, Position, key)
        return products.pair_plan(db, pos, locked(db, Sku, pos.sku_id),
                                  locked(db, Warehouse, pos.warehouse_id), command["unit"])
    if kind == "ncm":
        return products.tax_plan(locked(db, Sku, key), command)
    if kind == "rename":
        sku = locked(db, Sku, key)
        require(sku.name != command["name"], "商品名称未变化")
        return sku, sku.sku_code, {"name": sku.name}, command
    if kind == "setting":
        return integration.plan_setting(db, key, action, command)
    if kind == "entry":
        return ledger.new_entry(db, command)
    if kind == "receipt":
        return ledger.progress(locked(db, LedgerEntry, key), command)
    if kind == "sku":
        code = command["sku_code"]
        require(not db.scalar(scoped(Sku).filter_by(sku_code=code)), "SKU 编码已存在")
        return Sku(**scope()), code, {}, command
    if kind == "cost":
        sku = locked(db, Sku, key)
        last = db.scalar(scoped(SkuCost).filter_by(sku_id=key).order_by(SkuCost.id.desc()).limit(1))
        before = Cost.model_validate(last, from_attributes=True).model_dump(mode="json") if last else {}
        require(not last or Cost.model_validate(before) != Cost.model_validate(command), "成本未变化")
        return SkuCost(**scope(), sku_id=key, **command), sku.sku_code, before, command
    if kind == "sync":
        source = command["source"]
        inventory.lock(db)
        last = inventory.latest(db, source)
        return None, action, {"snapshot": last.id if last else None}, {"source": source}
    if kind == "push":
        inventory.lock(db)
        target = locked(db, inventory.Target, key)
        mapping, dto = inventory.validate_target(db, target)
        require(not dto.manual or command["manual_confirmed"], "平台库存已人工修改，需要再次确认")
        require(not db.scalar(scoped(inventory.StockOp).filter_by(key=inventory.push_key(mapping, target))),
                "该目标今日已处理，请重新同步核对")
        pos = db.scalar(scoped(Position).filter_by(sku_id=mapping.sku_id, warehouse_id=mapping.warehouse_id))
        if pos:
            balance = locked(db, inventory.Balance, target.balance_id)
            require(pos.mapped and pos.available == balance.available and pos.platform_quantity == dto.quantity,
                    "盘点或平台库存已变化，请重新同步")
        return pos, dto.item, {"quantity": dto.quantity}, {"quantity": target.target}
    if kind == "strategy":
        c = locked(db, Campaign, key)
        level = command["level"]
        ref = references(c)[level]
        require(ref, "未关联链接，请先配对")
        row = db.scalar(scoped(Strategy).filter_by(level=level, ref=ref).with_for_update())
        before = Policy.model_validate(row, from_attributes=True).model_dump(mode="json") if row else {}
        subject = {"活动": c.name, "SKU": locked(db, Sku, c.sku_id).sku_code, "链接": ref}[level]
        return row or Strategy(**scope(), level=level, ref=ref), level + " · " + subject, before, command["policy"]
    model = {"campaign": Campaign, "order": Order, "daily": Campaign,
             "ticket": Ticket, "inventory": Position}[kind]
    row = locked(db, model, key)
    value = command.get("value", "")
    subject = f"{kind} #{key}"
    fields = []
    if kind == "campaign":
        subject = row.name
        patch = campaign_patch(row, action, value)
        fields = ["paused"]
    elif kind == "order":
        subject = row.number
        try:
            patch = order_patch(db, row, action, value, command.get("retry", False))
        except HTTPException as exc:
            if "ids" in command and exc.status_code == 409:
                raise HTTPException(409, f"{row.number} · {exc.detail}") from exc
            raise
        fields = ["shipping_work", "sku_id", "qty", "queue", "warehouse_id", "label_status", "invoice_status", "failure", "address_missing"]
    elif kind == "daily":
        day = date.fromisoformat(command["date"])
        subject = row.name + " " + command["date"]
        row = db.scalar(scoped(Daily).filter_by(campaign_id=key, date=day).with_for_update())
        patch = dict(command["metrics"])
        fields = [*COSTS, "reviews", "net_profit"]
        net = realized({**(vars(row) if row else {}), **patch})
        require(net is None or abs(net) < 10**10, "净损益超出金额范围")
        patch["net_profit"] = str(net) if net is not None else None
        if not row:
            return Daily(**scope(), campaign_id=key, date=day), subject, {}, patch
    else:
        patch = command
        if kind == "inventory":
            subject = locked(db, Sku, row.sku_id).sku_code + " · " + locked(db, Warehouse, row.warehouse_id).code
        if kind == "ticket":
            subject = locked(db, Order, row.order_id).number + " · " + row.category
        require(any(getattr(row, k) != v for k, v in patch.items()), "内容未变化")
    before = {f: getattr(row, f) for f in set(fields).union(patch)}
    before = {k: str(v) if isinstance(v, Decimal) else v for k, v in before.items()}
    if "targeting" in patch:
        # The first edit must compare against the same listing defaults as the workspace.
        defaults = {"restock": 0, "name": locked(db, Sku, row.sku_id).name}
        source = db.scalar(scoped(Order).filter_by(sku_id=row.sku_id).where(Order.number.is_not(None))
                           .order_by(Order.id).limit(1))
        if source:
            defaults["price"] = int(source.price * 100)
        before["targeting"] = {**defaults, **before["targeting"]}
        patch["targeting"] = {**defaults, **patch["targeting"]}
    if kind == "campaign":
        require(any(before[k] != v for k, v in patch.items()), "配置未变化，请修改后提交")
    return row, subject, before, {**before, **patch}
