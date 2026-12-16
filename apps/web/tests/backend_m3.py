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
        page.screenshot(path=screens / f"backend-m3-{key}.png", animations="disabled")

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
    visit("/pricing")
    expect(page.get_by_text("建议挂牌价 R$ 71.05")).to_be_visible()
    weight = page.get_by_label("包装重量 kg")
    weight.fill("26")
    click("重新试算")
    expect(page.locator("main [role=alert]")).to_contain_text("trace_id")
    weight.fill("0.35")
    click("重新试算")
    expect(page.get_by_text("建议挂牌价 R$ 71.23")).to_be_visible()
    shot("pricing")
    click("提交成本审批")
    approve()
    visit("/pricing")
    expect(weight).to_have_value("0.3500")
    visit("/inventory/overview")
    expect(page.locator("tbody tr")).to_have_count(10)
    shot("overview")
    visit("/inventory")
    expect(page.locator("tbody tr")).to_have_count(10)
    shot("inventory")
    visit("/inventory/count")
    page.get_by_label("可用", exact=True).fill("185")
    shot("count")
    click("提交盘点")
    approve()
    visit("/inventory/ledger")
    expect(page.locator("tbody")).to_contain_text("186 → 185")
    shot("ledger")
    for source in ("平台", "海外仓"):
        visit("/inventory/sync")
        click("申请同步" + source)
        approve()
    visit("/inventory/sync")
    expect(page.locator("tbody")).to_contain_text("185")
    shot("sync")
    click("申请推送")
    approve()
    visit("/aftersales")
    text = page.get_by_label("翻译原文")
    text.fill("请稍等。")
    expect(page.locator("main")).to_contain_text("zh-CN → pt-BR")
    text.fill("Olá! O lado esquerdo do fone não funciona.")
    expect(page.locator("main")).to_contain_text("pt-BR → zh-CN")
    page.get_by_label("工单状态").select_option("处理中")
    page.get_by_placeholder("内部备注").fill("已记录买家反馈，等待核验照片。")
    click("提交工单审批")
    approve()
    visit("/aftersales")
    expect(page.get_by_placeholder("内部备注")).to_have_value("已记录买家反馈，等待核验照片。")
    expect(page.get_by_label("工单状态")).to_have_value("处理中")
    shot("tickets")
    page.locator(".demoTag").click()
    expect(page.locator(".demoTag")).to_contain_text("切换本地 API")
    assert not errors, errors
    print("M3 cost, trace, inventory, dual sync, push, ticket, preview and approvals PASS")
    browser.close()
