"""Run against an isolated seeded local Compose stack. Restores the original ROAS goal via approval."""
import os
from pathlib import Path
from decimal import Decimal
from datetime import date, timedelta
from playwright.sync_api import sync_playwright, expect

base = os.getenv("BASE_URL", "http://127.0.0.1:8080")
screens = Path(__file__).resolve().parents[3] / "docs/screenshots"


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1280, "height": 800}, color_scheme="light")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.set_default_timeout(7000)

    def ops(path):
        response = page.request.get(base + "/api/v1/ops/" + path)
        assert response.ok
        return response.json()

    def visit(path):
        assert page.goto(base + path).status == 200
        expect(page.locator(".demoTag")).to_contain_text("返回演示模式")

    def shot(name):
        page.screenshot(path=screens / ("backend-m2-" + name + ".png"), animations="disabled")

    page.goto(base)
    page.locator(".demoTag").click()
    page.locator('[name=password]').fill(os.environ["OWNER_PASSWORD"])
    page.get_by_text("登录并读取").click()
    expect(page.locator(".demoTag")).to_contain_text("返回演示模式")
    data = ops("workspace")
    assert not any(a["status"] == "pending" for a in ops("approvals"))
    assert int(page.locator(".actionTiles strong").first.inner_text()) == sum(j["urgent"] for j in data["jobs"])
    shot("home")
    visit("/bi/ads")
    shot("ads")
    cold = page.locator(".stageRow").filter(has_text="冷启动低价低ROI").first
    expect(cold).to_contain_text("部分数据未接入")
    progress = cold.inner_text()
    cold.get_by_text("设置打法").click()
    page.get_by_role("button", name="链接", exact=True).click()
    page.locator(".stageForm select").select_option("冷启动低价低ROI")
    for key, value in (("loss_limit", 300), ("watch_days", 14), ("ctr_floor", .8), ("cvr_floor", 3)):
        assert float(page.locator(f".stageForm [name={key}]").input_value()) == value
    shot("strategy")
    page.get_by_text("提交打法审批", exact=True).click()
    page.get_by_text("前往审批中心", exact=False).click()
    page.get_by_role("button", name="拒绝", exact=True).click()
    expect(page.get_by_role("button", name="拒绝", exact=True)).to_have_count(0)
    visit("/bi/ads")
    for n in (7, 14, 30, 9, 1):
        if n in (9, 1):
            page.get_by_text("自定义", exact=True).click()
            start = date.fromisoformat(data["asOf"]) - timedelta(days=n-1)
            page.get_by_label("开始日期").fill(str(start))
            page.get_by_text("应用", exact=True).click()
        else:
            page.get_by_text(f"近{n}天", exact=True).click()
        expect(page.locator(".adDaily tbody tr")).to_have_count(n)
        assert cold.inner_text() == progress
        rows = ops(f"daily?days={n}")
        actual = page.locator(".adStats").first.locator("b").all_inner_texts()
        for i, k in enumerate(("spend", "sales")):
            assert Decimal(actual[i].replace(",", "")) == sum(Decimal(r[k]) for r in rows)
    page.get_by_text("近30天", exact=True).click()
    expect(page.locator(".adDaily tbody tr")).to_have_count(30)
    target = data["configs"][0]["campaign"]
    line = page.locator(".roasLine").filter(has_text=target)
    expect(page.locator(".roasLine").filter(has_text="未设置目标").first).to_be_visible()
    expect(page.locator(".roasLine").filter(has_text="预算使用不足").first).to_be_visible()
    expect(page.locator(".issueAd")).to_have_count(data["adCount"])

    def goal():
        return next(c["productAds"]["target"] for c in ops("workspace")["configs"] if c["campaign"] == target)

    original = goal()
    for value in ("3.90", original):
        old = goal()
        line.click()
        dialog = page.locator("dialog")
        expect(dialog).not_to_contain_text("调竞价")
        expect(dialog).to_contain_text("ROAS objetivo")
        if value != original:
            shot("roas")
        dialog.get_by_label("调整目标 ROAS").fill(value)
        page.get_by_text("提交确认", exact=True).click()
        page.get_by_text("提交审批", exact=True).click()
        page.get_by_text("前往审批中心", exact=False).click()
        expect(page.get_by_text("待审批", exact=True)).to_be_visible()
        assert goal() == old
        page.reload()
        expect(page.locator(".demoTag")).to_contain_text("返回演示模式")
        if value != original:
            shot("approval")
        page.get_by_role("button", name="批准", exact=True).click()
        expect(page.get_by_role("button", name="批准", exact=True)).to_have_count(0)
        visit("/bi/ads")
        assert goal() == value
        expect(line).to_contain_text("3–4 天")
        assert ops("audit")[0]["changes"]["status"] == "approved"
    visit("/orders")
    shot("orders")
    page.locator(".jobTable tbody tr").first.locator("button").first.click()
    page.get_by_role("button", name="搁置", exact=True).click()
    page.get_by_text("已提交审批 1 单", exact=False).click()
    expect(page.get_by_text("待审批", exact=True)).to_be_visible()
    page.get_by_role("button", name="拒绝", exact=True).click()
    expect(page.get_by_role("button", name="拒绝", exact=True)).to_have_count(0)
    visit("/orders")
    assert ops("audit")[0]["changes"]["status"] == "rejected"
    assert [(j["id"], j["queue"]) for j in data["jobs"]] == [(j["id"], j["queue"]) for j in ops("workspace")["jobs"]]
    assert page.evaluate("!localStorage.getItem('v6.orders') && !localStorage.getItem('v6.ads')")
    page.locator(".demoTag").click()
    expect(page.locator(".demoTag")).to_contain_text("切换本地 API")
    assert not errors, errors
    print("API summaries, pending, approval, reload, reversal, rejection and mode switch PASS")
    browser.close()
