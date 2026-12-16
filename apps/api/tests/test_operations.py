from datetime import datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest

from app.models.operations import Audit, Campaign, Insight
from app.scope import scoped
from app.seed import seed
from app.services.insights import BRT, advertising
from test_m1 import context, login

ROOT = "/api/v1/ops"


def decide(client, proposal, approve=True):
    assert proposal.status_code == 202, proposal.text
    assert proposal.json()["status"] == "pending"
    return client.post(f"{ROOT}/approvals/{proposal.json()['id']}/decision", json={"approve": approve})


def apply(client, proposal):
    result = decide(client, proposal)
    assert result.status_code == 200, result.text
    return result.json()["after"]


@pytest.fixture
def demo(context, tmp_path):
    client, db = context
    login(client)
    directory = Path("/app/demo")
    if not directory.exists():
        directory = Path(__file__).resolve().parents[2] / "web" / "mocks"
    # The legacy SKU code is unique even across isolated test scopes.
    prefix = uuid4().hex
    for name in ("products", "orders", "stock", "ads", "mapping", "support"):
        path = directory / (name + ".json")
        (tmp_path / path.name).write_text(path.read_text().replace("HL-", prefix + "HL-"))
    assert seed(db, tmp_path)
    db.flush()
    assert not seed(db, tmp_path)
    return client, db


def test_seed_scope_and_approval(demo, monkeypatch):
    client, db = demo
    assert client.get(ROOT + "/stores").json()[0]["name"] == "HLSBRASIL"
    assert len(client.get("/api/v1/skus").json()) == 9
    for path, count in [("campaigns", 8), ("daily?days=60", 480), ("daily?days=7", 56),
                        ("warehouses", 4), ("inventory", 10), ("orders", 28), ("tickets", 6)]:
        result = client.get(f"{ROOT}/{path}")
        assert result.status_code == 200 and len(result.json()) == count
    assert client.get(ROOT + "/advisor").json() == {"status": "未接入"}
    key = db.scalar(scoped(Campaign).filter_by(paused=False)).id
    url = f"{ROOT}/campaigns/{key}"
    assert client.patch(url, json={"paused": True, "tenant_id": 1}).status_code == 422
    pending = client.patch(url, json={"paused": True}, headers={"X-Owner-Approve": "false"})
    assert pending.status_code == 202
    assert not db.scalar(scoped(Campaign).filter_by(id=key)).paused
    monkeypatch.setattr("app.scope.current_tenant", lambda: 99887766)
    assert client.get(ROOT + "/orders").json() == []
    assert client.get(ROOT + "/insights").json() == []
    assert client.patch(url, json={"paused": True}).status_code == 409
    client.headers.clear()
    assert client.get(ROOT + "/insights").status_code == 401


def test_pause_metrics_and_snapshots(demo):
    client, db = demo
    campaigns = client.get(ROOT + "/campaigns").json()
    lamp = next(c for c in campaigns if c["paused"])
    url = f"{ROOT}/campaigns/{lamp['id']}"

    def stored():
        return [x.snapshot for x in db.scalars(scoped(Insight)) if x.snapshot["object"] == lamp["name"]]

    assert not stored()
    assert apply(client, client.patch(url, json={"paused": False}))["paused"] is False
    assert stored()
    apply(client, client.patch(url, json={"paused": True}))
    assert not stored()
    apply(client, client.patch(url, json={"paused": False}))
    today = datetime.now(BRT).date()
    daily = f"{url}/daily/{today}"
    facts = dict(impressions=10000, clicks=50, spend="20.00", orders=1, sales="100.00",
                 total="110.00", budget="30.00", visits=100, units=1, organic=1)
    assert client.put(daily, json={**facts, "clicks": 10001}).status_code == 422
    assert apply(client, client.put(daily, json=facts))["spend"] == "20.00"
    single = client.get(ROOT + "/insights?days=1&object_type=活动").json()
    assert not any(r["object"] == lamp["name"] for r in single)
    assert any(r["reasonCode"] == "CVR_STOP" for r in single)
    for age in (1,2):
        apply(client, client.put(f"{url}/daily/{today - timedelta(days=age)}", json=facts))
    rows = client.get(ROOT + "/insights?days=3&object_type=活动").json()
    assert [r["priority"] for r in rows] == sorted([r["priority"] for r in rows], reverse=True)
    matched = [r for r in rows if r["object"] == lamp["name"]]
    assert [r["reasonCode"] for r in matched] == ["ROAS_BELOW_TARGET", "HIGH_IMP_LOW_CTR"]
    assert matched[0]["evidence"][0] == {"field": "ROAS", "value": 5, "benchmark": 7}
    assert matched[0]["priority"] == pytest.approx(4000 - 20000 / 7)
    assert client.get(ROOT + "/audit").json()[0]["changes"]["after"]["sales"] == "100.00"


def test_inventory_order_ticket_events(demo):
    client, db = demo
    pos = client.get(ROOT + "/inventory").json()[0]
    url = f"{ROOT}/inventory/{pos['id']}"
    assert client.put(url, json={"available": -1, "transit": 10}).status_code == 422
    for n, code in [(0, "OUT_OF_STOCK"), (1, "LOW_STOCK")]:
        apply(client, client.put(url, json={"available": n, "transit": 100}))
        assert any(x.snapshot["reasonCode"] == code and "HL-AU-001" in x.snapshot["object"]
                   for x in db.scalars(scoped(Insight)))
    order = client.get(ROOT + "/orders?queue=1").json()[0]
    path = f"{ROOT}/orders/{order['id']}"
    assert apply(client, client.patch(path + "/hold", json={"hold": True}))["queue"] == 6
    assert client.patch(path + "/hold", json={"hold": True}).status_code == 409
    assert apply(client, client.patch(path + "/hold", json={"hold": False}))["queue"] == 1
    assert len(client.get(path + "/steps").json()) == 3
    ticket = client.get(ROOT + "/tickets").json()[0]
    apply(client, client.patch(f"{ROOT}/tickets/{ticket['id']}", json={"state": "已完成"}))
    assert db.scalar(scoped(Audit).order_by(Audit.id.desc())).action == "ticket.state"
    rows = client.get(ROOT + "/insights?object_type=订单").json()
    assert {r["reasonCode"] for r in rows} >= {"BUFFERING_BLOCKED", "PUSH_FAILED", "ORDER_EXPIRING_OR_OVERDUE"}
    assert [r["priority"] for r in rows] == sorted([r["priority"] for r in rows], reverse=True)


def test_ad_boundaries():
    assert not list(advertising("a", 1500, 10000, 1, 10000, 100, 1500))
    result = list(advertising("a", 100, 0, 0, 10000, 20, 101, 4))
    assert [r.reasonCode for r in result] == ["SPEND_NO_ORDER", "HIGH_IMP_LOW_CTR",
                                              "CLICK_NO_CONVERT"]
    assert result[0].suggestedAction[0].action == "暂停"
    assert result[2].suggestedAction[0].action == "改售价"


def test_rebuild_failure_rolls_back(demo, monkeypatch):
    client, db = demo
    db.commit()
    key = db.scalar(scoped(Campaign).filter_by(paused=False)).id
    pending = client.patch(f"{ROOT}/campaigns/{key}", json={"paused": True})
    before = [r.id for r in db.scalars(scoped(Audit))]

    def fail_after_flush(db):
        db.flush()
        raise RuntimeError("injected fault")

    monkeypatch.setattr("app.routers.operations.refresh", fail_after_flush)
    response = decide(client, pending)
    assert response.status_code == 500
    db.rollback()
    assert db.scalar(scoped(Campaign).filter_by(id=key)).paused is False
    assert [r.id for r in db.scalars(scoped(Audit))] == before


def test_owner_session_workspace_and_approval(demo):
    client, db = demo
    client.headers.clear()
    assert client.get(ROOT + "/workspace").status_code == 401
    session = "/api/v1/settings/session"
    assert client.post(session, json=dict(username="owner", password="test-only-password")).is_success
    data = client.get(ROOT + "/workspace?days=7").json()
    assert len(data["rows"]) == 112 and len(data["jobs"]) == 28
    assert data["findings"] == client.get(ROOT + "/insights?days=7").json()
    c = next(c for c in data["configs"] if not c["paused"])
    url = ROOT + "/approvals"
    cmd = dict(kind="campaign", key=c["dbId"], action="调整目标 ROAS", value="3.21")
    assert client.post(url, json={**cmd, "action":"调竞价"}).status_code == 409
    assert client.post(url, json={**cmd, "before": {}}).status_code == 422
    p = client.post(url, json=cmd, headers={"X-Owner-Approve": "true"})
    assert client.post(url, json=cmd).status_code == 409
    assert decide(client, p, False).json()["status"] == "rejected"
    assert decide(client, p).status_code == 409
    row = db.scalar(scoped(Campaign).filter_by(id=c["dbId"]))
    assert str(row.target_value) == c["productAds"]["target"]
    p = client.post(url, json=cmd)
    row.target_value = 10
    db.commit()
    assert decide(client, p).status_code == 409
    assert decide(client, p, False).is_success
    p = client.post(url, json=cmd)
    apply(client, p)
    db.expire_all()
    assert client.get(ROOT + "/workspace").json()["history"][0]["after"] == "ROAS 3.21"
    logs = client.get(ROOT + "/audit").json()
    assert [l["changes"]["status"] for l in logs[:2]] == ["approved", "pending"]
    assert logs[0]["changes"]["approval_id"] == p.json()["id"]
    assert client.get(url).json()[0]["decided_by"] == "owner"
    client.delete(session)
    assert client.get(url).status_code == 401


def test_order_block_and_assignment(demo):
    client, db = demo
    data = client.get(ROOT + "/workspace").json()
    def submit(j, action, value=""):
        return client.post(ROOT + "/approvals", json=dict(kind="order", key=j["dbId"],
                                                           action=action, value=value, retry=True))
    blocked = next(j for j in data["jobs"] if j["buffering"])
    assert submit(blocked, "开票").status_code == 409
    job = next(j for j in data["jobs"] if j["queue"] == 0 and not j["reason"])
    assert submit(job, "发货").status_code == 409
    p = submit(job, "分仓", job["warehouse"])
    assert apply(client, p)["queue"] == 7
    assert decide(client, p).status_code == 409
    assert "授权" in submit(job, "推仓").json()["message"]
    db.expire_all()
    j = next(j for j in client.get(ROOT + "/workspace").json()["jobs"] if j["id"] == job["id"])
    assert j["queue"] == 7 and j["steps"][-1]["action"] == "分仓"


def test_campaign_first_edit_and_persisted_review(demo):
    client, db = demo
    data = client.get(ROOT + "/workspace").json()
    c = next(c for c in data["configs"] if not c["paused"])
    assert "稳定盈利期" in data["adConclusion"]
    for action, field, value in [("改标题", "name", "新标题"), ("改售价", "price", 5021),
                                 ("补货", "restock", 9), ("改主图", "photo", 14)]:
        value = 0 if action == "改主图" and c[field] == value else value
        p = client.post(ROOT + "/approvals", json=dict(kind="campaign", key=c["dbId"],
                                                       action=action, value=str(value)))
        assert p.json()["before"]["targeting"][field] == c[field]
        apply(client, p)
        db.expire_all()
        current = client.get(ROOT + "/workspace").json()
        assert next(r for r in current["configs"] if r["dbId"] == c["dbId"])[field] == value
        assert current["history"][0]["action"] == action
    assert data["rows"] == current["rows"]


def test_policy_hierarchy_and_stage_approval(demo):
    client, _ = demo
    def workspace(days=30):
        return client.get(ROOT + f"/workspace?days={days}").json()
    c = workspace()["configs"][0]
    url = f"{ROOT}/campaigns/{c['dbId']}/strategy/"
    today = datetime.now(BRT).date().isoformat()

    def codes():
        return [i["reasonCode"] for i in workspace()["findings"] if i["object"] == c["campaign"]]

    assert "ROAS_BELOW_TARGET" in codes()
    assert client.put(url+"活动", json={"strategy":"冷启动低价低ROI"}).status_code == 422
    p = client.put(url+"链接", json=dict(strategy="冷启动低价低ROI", started=today,
                                     loss_limit="25.00", watch_days=7, goal_reviews=3))
    assert "ROAS_BELOW_TARGET" in codes()
    apply(client, p)
    assert "ROAS_BELOW_TARGET" not in codes()
    stage = workspace(7)["configs"][0]["stage"]
    assert stage["source"] == "链接" and stage["progress"]["loss"] is None
    assert stage["progress"] == workspace(30)["configs"][0]["stage"]["progress"]
    apply(client, client.put(url+"活动", json=dict(strategy="清仓引流", started=today)))
    assert not codes()
    apply(client, client.put(url+"活动", json=dict(strategy="稳定盈利", started=today, target_roas=1)))
    assert "ROAS_BELOW_TARGET" not in codes()
    apply(client, client.put(url+"活动", json=dict(strategy="未设")))
    assert workspace()["configs"][0]["stage"]["source"] == "链接"


def test_cold_stops_and_missing_facts():
    from types import SimpleNamespace
    from decimal import Decimal
    from app.services.strategy import Policy, progress, cold_alerts, realized
    today = datetime.now(BRT).date()
    policy = Policy(strategy="冷启动低价低ROI", started=today, loss_limit=300, watch_days=14,
                    ctr_floor="0.80", cvr_floor=3)
    row = SimpleNamespace(date=today, impressions=10000, clicks=100, orders=3, reviews=0,
                          total=100, purchase=100, inbound=50, commission=20, last_mile=40,
                          packing=10, spend=150, budget=1000, return_loss=30)

    def alerts(out=False, blocked=0):
        state = progress(policy, [row], today)
        return [x[0] for x in cold_alerts(policy, [row], state, out, blocked)]

    assert realized(vars(row)) == -300
    assert alerts() == ["LOSS_LIMIT"]
    row.return_loss = Decimal("29.99")
    assert alerts() == []
    row.return_loss = Decimal("30.01")
    assert alerts() == ["LOSS_LIMIT"]
    row.return_loss = None
    state = progress(policy, [row], today)
    assert state["loss"] is None and state["missing"] == ["退款退货损失"]
    assert not alerts()
    row.impressions, row.clicks, row.orders = 9999, 19, 0
    assert not alerts()
    row.impressions = 10000
    assert alerts() == ["CTR_STOP"]
    row.clicks = 20
    assert alerts() == ["CTR_STOP", "CVR_STOP"]
    row.clicks = 80
    assert alerts() == ["CVR_STOP"]
    policy.ctr_floor = policy.cvr_floor = None
    assert not alerts()
    row.spend = 1001
    assert alerts(True, 1) == ["OUT_OF_STOCK", "FULFILLMENT_RISK"]
    row.spend = 1000
    policy.started = today.fromordinal(today.toordinal()-13)
    assert not alerts()
    policy.started = today.fromordinal(today.toordinal()-14)
    assert alerts() == ["WATCH_EXPIRED"]


def test_actual_profit_from_approved_daily_facts(demo):
    client, db = demo
    today = datetime.now(BRT).date()
    c = client.get(ROOT + "/workspace").json()["configs"][0]
    url = f"{ROOT}/campaigns/{c['dbId']}"
    apply(client, client.put(url + "/strategy/活动", json=dict(strategy="冷启动低价低ROI",
                                                            started=str(today), loss_limit="300.00")))
    payload = dict(impressions=10000, clicks=50, spend="150.00", orders=0, sales=0,
                   total=100, budget=900, visits=20, units=0, organic=1, purchase=100,
                   inbound=50, commission=20, last_mile=40, packing=10, return_loss=30)
    day = url + "/daily/" + str(today)
    assert client.put(day, json={**payload, "net_profit": 50}).status_code == 422
    assert apply(client, client.put(day, json=payload))["net_profit"] == "-300.00"
    db.expire_all()
    for n in (7, 14, 30, 9, 1):
        data = client.get(ROOT + f"/workspace?days={n}").json()
        state = data["configs"][0]["stage"]["progress"]
        assert state["loss"] == "300.00" and state["elapsed"] == 1
        codes = [r["reasonCode"] for r in data["findings"] if r["object"] == c["campaign"]]
        assert "LOSS_LIMIT" in codes and "SPEND_NO_ORDER" not in codes
    apply(client, client.put(day, json={**payload, "packing": None}))
    assert client.get(ROOT + "/workspace").json()["configs"][0]["stage"]["progress"]["loss"] is None


def test_unset_is_not_stable_and_agent_cannot_write(demo):
    from pydantic import ValidationError
    from app.agents.advisor import Advice
    client, _ = demo
    c = client.get(ROOT + "/workspace").json()["configs"][0]
    apply(client, client.put(f"{ROOT}/campaigns/{c['dbId']}/strategy/SKU", json={"strategy": "未设"}))
    data = client.get(ROOT + "/workspace").json()
    assert data["configs"][0]["stage"]["policy"]["strategy"] == "未设"
    assert all(f["object"] != c["campaign"] for f in data["findings"])
    with pytest.raises(ValidationError):
        Advice(status="已接入", suggestion="诊断", evidenceIds=[])
    with pytest.raises(ValidationError):
        Advice(status="已接入", suggestion="诊断", evidenceIds=["a"], approve=True)


def test_product_ads_tips_are_not_tasks_and_budget_needs_approval(demo):
    client, db = demo
    workspace = ROOT + "/workspace"
    data = client.get(workspace).json()
    c = next(c for c in data["configs"] if c["campaign"].startswith("保温杯"))
    assert any("80%" in tip for tip in c["productAds"]["tips"])
    assert not any(f["object"] == c["campaign"] for f in data["adTodos"])
    assert not next(r for r in data["configs"] if r["strategy"].startswith("冷启动"))["productAds"]["tips"]
    row = db.scalar(scoped(Campaign).filter_by(id=c["dbId"]))
    old = row.budget
    p = client.post(ROOT + "/approvals", json=dict(kind="campaign", key=row.id, action="改预算", value="5210"))
    assert row.budget == old and row.adjusted_on is None
    apply(client, p)
    db.expire_all()
    assert str(row.daily_budget) == "52.10" and row.adjusted_on == datetime.now(BRT).date()
    after = client.get(workspace).json()
    assert data["rows"] == after["rows"]
    changed = next(r for r in after["configs"] if r["dbId"] == row.id)
    assert not changed["productAds"]["tips"] and "观察中" in changed["productAds"]["observation"]
