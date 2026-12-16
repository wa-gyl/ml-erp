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
        page.screenshot(path=screens / f"backend-m5-{key}.png", animations="disabled")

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
    visit("/pricing/mapping")
    expect(page.locator("tbody tr")).to_have_count(9)
    row = page.locator("tr").filter(has_text="HL-HM-028")
    row.get_by_text("去配对").click()
    shot("mapping")
    click("提交配对审批")
    expect(row).to_contain_text("未映射")
    approve()
    visit("/pricing/mapping")
    expect(row).to_contain_text("SP-HM-1028")
    expect(row).to_contain_text("已配对")
    visit("/inventory")
    expect(row.first).not_to_contain_text("未映射")

    visit("/tax/pending")
    expect(page.locator(".ncmCard")).to_have_count(9)
    shot("ncm")
    click("换一个")
    click("提交人工确认 85181090")
    expect(page.locator(".ncmCard")).to_have_count(9)
    page.get_by_text("已提交 · 去审批中心").first.click()
    expect(page.get_by_role("button", name="拒绝", exact=True)).to_have_count(1)
    click("拒绝")
    expect(page.get_by_role("button", name="拒绝", exact=True)).to_have_count(0)
    visit("/tax/pending")
    click("提交人工确认 85183000")
    approve()
    visit("/tax/pending")
    expect(page.locator(".ncmCard")).to_have_count(8)
    visit("/pricing")
    expect(page.locator("tbody tr").first).to_contain_text("85183000")
    shot("confirmed")

    visit("/bi/products")
    expect(page.locator("tbody tr")).to_have_count(9)
    shot("products")
    page.get_by_label("最低销量").fill("5")
    page.get_by_label("最高销量").fill("1")
    click("查询")
    expect(page.locator("main [role=alert]")).to_contain_text("trace_id")
    page.get_by_label("最低销量").fill("")
    page.get_by_label("最高销量").fill("")
    page.get_by_placeholder("SKU、商品名称、平台链接").fill("HL-AU-001")
    click("查询")
    expect(page.locator("tbody tr")).to_have_count(1)
    with page.expect_download() as download:
        click("导出明细")
    assert "HL-AU-001" in download.value.path().read_text()
    click("编辑 / 历史")
    expect(page.locator("dialog tbody tr")).to_have_count(7)
    page.get_by_label("商品名称", exact=True).fill("无线蓝牙头戴式耳机 · 黑色")
    click("提交名称审批")
    approve()
    visit("/bi/products")
    page.reload()
    expect(page.locator("tbody tr").first).to_contain_text("无线蓝牙头戴式耳机 · 黑色")
    visit("/approvals")
    expect(page.locator("main")).to_contain_text("配对仓库 SKU")
    shot("approvals")
    page.locator(".demoTag").click()
    expect(page.locator(".demoTag")).to_contain_text("切换本地 API")
    assert not errors, errors
    print("M5 mapping, NCM reject/approve, catalog, metrics, CSV, history, rename, reload and trace PASS")
    browser.close()
