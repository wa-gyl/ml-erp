import json
from datetime import datetime, timezone

import httpx
from cryptography.fernet import InvalidToken
from fastapi import HTTPException

from app.models.external_ops import ExternalOp
from app.models.operations import Audit, OperationApproval
from app.scope import scope, scoped
from app.services import oauth


def snapshot(db, page, update):
    provider, revision = oauth.application(db)
    binding = db.scalar(scoped(ExternalOp).filter_by(idempotency_key=oauth.binding_key()))
    if not binding or binding.payload.get("revision") != revision:
        raise HTTPException(409, "请先授权当前美客多应用")
    approval = db.scalar(scoped(OperationApproval).filter_by(id=binding.payload["approval"], kind="ml_oauth", status="approved"))
    if not approval or approval.command.get("read_snapshot") is not True:
        raise HTTPException(409, "请重新提交并批准包含只读同步的授权申请")
    if update:
        oauth.execute(db, provider)
    credential = oauth.locked_credential(db)
    if not credential or credential.expires_at <= datetime.now(timezone.utc):
        raise HTTPException(409, "请刷新授权")
    seller = credential.seller_id
    if seller != approval.command["seller_id"]:
        raise HTTPException(409, "授权店铺不一致，请重新授权")
    key = f"{oauth.binding_key()}:snapshot:{seller}:{binding.payload['approval']}:{page}"
    row = db.scalar(scoped(ExternalOp).filter_by(idempotency_key=key))
    box = oauth.cipher()
    if not update:
        return json.loads(box.decrypt(row.payload["encrypted"])) if row else None
    try:
        token = box.decrypt(credential.access_token).decode()
        profile, orders, items, listings = provider.seller_page(token, seller, page)
        if (profile["id"] != seller or profile["site_id"] != "MLB"
                or any(o["seller"]["id"] != seller for o in orders["results"])
                or any(i["seller_id"] != seller for i in listings)
                or sorted(items["results"]) != sorted(i["id"] for i in listings)):
            raise ValueError("unexpected seller or listing")
        data = {
            "seller": str(seller), "name": profile["nickname"], "time": datetime.now(timezone.utc).isoformat(),
            "orderCount": orders["paging"]["total"], "itemCount": items["paging"]["total"],
            "orders": [{"id": str(o["id"]), "date": o["date_created"], "status": o["status"],
                        "amount": o.get("total_amount"), "currency": o.get("currency_id"),
                        "title": " / ".join(x["item"]["title"] for x in o["order_items"])}
                       for o in orders["results"]],
            "items": [{"id": i["id"], "title": i["title"], "status": i["status"],
                       "price": i.get("price"), "currency": i.get("currency_id"),
                       "stock": i.get("available_quantity")} for i in listings],
        }
    except (httpx.HTTPError, InvalidToken, ValueError, KeyError, TypeError):
        raise HTTPException(502, "同步失败，请检查巴西站卖家账号、订单和商品读取权限后重试。原数据已保留。") from None
    if not row:
        row = ExternalOp(**scope(), provider="ml", op_type="read_snapshot", idempotency_key=key)
        db.add(row)
    row.status = "done"
    row.payload = {"encrypted": box.encrypt(json.dumps(data).encode()).decode()}
    db.add(Audit(**scope(), actor="owner", action="美客多只读同步", subject=str(seller),
                 changes={"page": page, "approval": binding.payload["approval"], "time": data["time"]}))
    db.commit()
    return data
