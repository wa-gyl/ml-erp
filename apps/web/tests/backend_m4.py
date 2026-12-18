"""Run against an isolated, freshly seeded local database. Leaves approved demo records."""
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

base = os.getenv("BASE_URL", "http://127.0.0.1:8080")
screens = Path(__file__).resolve().parents[3] / "docs/screenshots"

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1280, "height": 800}, color_scheme="light")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.set_default_timeout(8500)

    def visit(path):
        assert page.goto(base + path).status == 200
        expect(page.locator(".demoTag")).to_contain_text("本地 API")

    def shot(key):
        page.screenshot(path=screens / f"backend-m4-{key}.png", animations="disabled")

    def click(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def approve():
        page.get_by_text("已提交 · 去审批中心").first.click()
        expect(page.get_by_role("button", name="批准", exact=True)).to_have_count(1)
        click("批准")
        expect(page.get_by_role("button", name="批准", exact=True)).to_have_count(0)
        audit = page.request.get(base + "/api/v1/ops/audit").json()[0]["changes"]
        assert audit["status"] == "approved" and "execution_error" not in audit

    page.goto(base)
    page.locator(".demoTag").click()
    page.locator("[name=password]").fill(os.environ["OWNER_PASSWORD"])
    click("登录并读取")
    expect(page.locator(".actionTiles")).to_be_visible()
    shot("home")

    def fill(name, value):
        page.locator(f'[name="{name}"]').fill(value)

    def register(path, label, category, amount, note, **extra):
        visit(path)
        page.get_by_role("button", name=label).click()
        if path == "/purchase":
            fill("category", category)
        else:
            page.locator("select[name=category]").select_option(category)
        for k, v in extra.items():
            fill(k, v)
        fill("day", "2026-12-16")
        fill("amount", amount)
        fill("note", note)
        click("提交审批")
        expect(page.locator("tbody")).not_to_contain_text(note)
        approve()
        visit(path)
        page.reload()
        row = page.locator("tbody tr").filter(has_text=note)
        for value in (category, amount, "2026-12-16", note):
            expect(row).to_contain_text(value)

    register("/purchase", "登记采购", "影音配件", "1860.50", "耳机首批备货", number="PO-BR-1201",
             supplier="本地演示供应商", sku_count="3", units="100")
    for state, n in [("已下单", "0"), ("在途", "40")]:
        click("更新进度")
        page.locator("select[name=state]").select_option(state)
        fill("received", n)
        click("提交审批")
        approve()
        visit("/purchase")
        expect(page.locator("tbody")).to_contain_text(state)
    expect(page.locator("tbody")).to_contain_text("40.00%")
    shot("purchase")
    register("/bi/full", "登记费用", "仓储费", "125.25", "十二月仓租", warehouse="Cajamar FULL · SP")
    register("/bi/full", "登记费用", "贴标费", "24.75", "补贴标签", warehouse="Cajamar FULL · SP")
    expect(page.locator("main")).to_contain_text("150.00")
    shot("full")
    page.get_by_label("费用筛选").select_option("贴标费")
    expect(page.locator("tbody tr")).to_have_count(1)
    page.get_by_label("开始日期").fill("2026-12-17")
    page.get_by_label("结束日期").fill("2026-12-16")
    expect(page.locator("main [role=alert]")).to_contain_text("trace_id")
    register("/bi/profit", "登记收入/成本", "销售额", "1200.00", "巴西站销售收入")
    register("/bi/profit", "登记收入/成本", "采购成本", "720.00", "当期销货成本")
    register("/bi/profit", "登记收入/成本", "平台佣金", "144.00", "平台结算")
    expect(page.locator("main")).to_contain_text("336.00")
    expect(page.locator("main")).to_contain_text("28.00%")
    with page.expect_download() as download:
        click("导出构成")
    assert "净利润,336.00,28.00%" in download.value.path().read_text()
    shot("profit")
    visit("/settings")
    fill("app_id", "102401")
    secret = "local-demo-only-7246"
    fill("client_secret", secret)
    click("提交保存审批")
    approve()
    visit("/settings")
    expect(page.locator("[name=client_secret]")).to_have_value("")
    expect(page.locator("[name=client_secret]")).to_have_attribute("placeholder", "••••••••7246　留空保留")
    click("模拟 OAuth 授权")
    approve()
    visit("/settings")
    expect(page.locator(".setCard header")).to_contain_text("已授权")
    click("测试连接")
    approve()
    visit("/settings")
    expect(page.locator(".setCard header")).to_contain_text("已授权")
    shot("settings")
    for path in ["ops/approvals", "ops/audit", "settings/integrations", "settings/logs"]:
        response = page.request.get(base + "/api/v1/" + path)
        assert response.ok and secret not in response.text()
    assert secret not in page.evaluate("JSON.stringify(localStorage)")
    visit("/approvals")
    expect(page.locator("main")).to_contain_text("登记采购")
    shot("approvals")
    page.locator(".demoTag").click()
    expect(page.locator(".demoTag")).to_contain_text("切换本地 API")
    assert not errors, errors
    print("M4 purchase, receipts, FULL, profit, CSV, trace, settings, masking, approvals and reload PASS")
    browser.close()
