"""Use an isolated, seeded Compose database. All settings and shipping writes require approval."""
import os
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

base = os.getenv("BASE_URL", "http://127.0.0.1:8080")
screens = Path(__file__).resolve().parents[3] / "docs/screenshots"

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1280, "height": 800}, color_scheme="light")
    page.set_default_timeout(7000)
    page.on("dialog", lambda d: d.accept())
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: errors.append(r.url) if not r.url.startswith(base + "/") else None)
    rows = page.locator(".ship tbody tr")

    def visit(view):
        assert page.goto(base + "/orders/" + view).ok
        expect(page.locator(".ship")).to_be_visible()

    def shot(key):
        page.evaluate("document.fonts.ready")
        page.screenshot(path=screens / f"shipping-{key}.png", animations="disabled")

    def click(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def approve():
        expect(page.get_by_role("status")).to_contain_text("已提交审批")
        page.get_by_role("status").get_by_role("link").click()
        click("批准")
        expect(page.get_by_role("button", name="批准", exact=True)).to_have_count(0)
        assert page.request.get(base + "/api/v1/ops/audit").json()[0]["changes"]["status"] == "approved"

    visit("all")
    expect(rows).to_have_count(28)
    shot("orders")
    page.get_by_label("搜索订单").fill("Ana Costa")
    expect(rows.first).to_contain_text("Ana Costa")
    click("同步订单")
    expect(page.get_by_role("status")).to_contain_text("演示只读")
    assert not page.evaluate("localStorage.getItem('v6.orders')")
    visit("archive")
    history = rows.count()
    visit("recent")
    assert history > 0 and history + rows.count() == 28
    visit("invoice")
    expect(page.locator(".shipNotice")).to_contain_text("Buffering")
    shot("invoice")
    page.locator(".tabs6 button").filter(has_text="开票失败").click()
    expect(rows).to_have_count(1)
    visit("print")
    page.get_by_label("全选订单").check()
    click("批量打印")
    expect(page.locator(".shippingLabel")).to_have_count(3)
    shot("preview")
    page.get_by_label("标签模板").select_option("A4")
    expect(page.locator(".shippingLabel.a4Label")).to_have_count(3)
    page.keyboard.press("Escape")
    page.locator(".demoTag").click()
    page.locator("[name=password]").fill(os.environ["OWNER_PASSWORD"])
    click("登录并读取")
    expect(page.locator(".demoTag")).to_contain_text("本地 API")
    visit("invoice")
    rows.filter(has_text="2000014126507126").first.get_by_role("button", name="开票").click()
    expect(page.get_by_role("status")).to_contain_text("不能开票")
    visit("waves")
    wave = page.locator(".ship section:has(.waveRow)").filter(has_text="Guarulhos WMS").first
    wave.get_by_role("button", name="生成波次").first.click()
    approve()
    visit("waves")
    expect(page.locator(".waveRow").filter(has_text="W-").first).to_be_visible()
    shot("waves")
    for action in ["拣货", "分拣", "组包"]:
        click(action)
        approve()
        visit("packing")
    page.reload()
    expect(page.locator(".waveRow").filter(has_text="已组包").first).to_be_visible()
    shot("packing")
    settings = base + "/api/v1/settings/integrations"
    for method, suffix, payload in [
        ("PUT", "", dict(key="ml", app_id="1024", client_secret=uuid4().hex)),
        ("POST", "/ml/oauth", {}),
    ]:
        response = page.request.fetch(settings+suffix, method=method, data=payload,
                                      headers={"Idempotency-Key": str(uuid4())})
        assert response.status == 202, response.text()
        assert page.request.post(base + f"/api/v1/ops/approvals/{response.json()['id']}/decision",
                                 data={"approve": True}).ok
    visit("auto")
    shot("auto")
    click("自动打单预览")
    click("模拟打印失败")
    approve()
    visit("auto")
    expect(rows.first).to_contain_text("失败")
    click("自动打单预览")
    click("提交打印审批")
    approve()
    visit("auto")
    click("打印记录")
    expect(page.locator("dialog")).to_contain_text("已打印")
    expect(page.locator("dialog")).to_contain_text("失败")
    shot("records")
    assert not errors, errors
    print("Shipping demo guard, filters, templates, Buffering, wave, pick, sort, pack, print, audit PASS")
    browser.close()
