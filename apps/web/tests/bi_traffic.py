"""Playwright checks for the traffic and profit views in demo mode."""
import csv
from datetime import date, timedelta
import os
from decimal import Decimal
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

screens = Path(__file__).resolve().parents[3] / "docs/screenshots"
base = os.getenv("BASE_URL", "http://127.0.0.1:8080")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1280, "height": 800}, color_scheme="light")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(6000)

    def click(text):
        page.get_by_role("button", name=text, exact=True).first.click()

    def shot(key):
        page.evaluate("document.fonts.ready")
        page.screenshot(path=screens / f"bi-v2-{key}.png", animations="disabled")

    assert page.goto(base + "/bi/ads").ok
    expect(page.locator(".trafficKpis button")).to_have_count(16)
    for label in ("竞争力分析", "竞品监控", "Listing优化", "经营决策", "退货管理"):
        expect(page.get_by_text(label, exact=True)).to_have_count(0)
    shot("traffic")
    page.locator(".trafficKpis button").nth(11).click()
    expect(page.locator("h2").filter(has_text="ACOS").first).to_be_visible()
    for view, key in [("按店铺", "store"), ("品牌广告", "brand"), ("DSP广告", "dsp")]:
        click(view)
        expect(page.locator(".viewTable th").first).to_have_text("店铺")
        if key != "store":
            assert set(page.locator(".viewTable tbody td").all_inner_texts()[1:]) == {"接口未接入"}
        shot(key)
    click("按时段")
    for group in ("按 familyID", "按父体", "按 SKU"):
        click(group)
        expect(page.locator(".salesGrid tbody tr").first).to_be_visible()
    page.locator(".salesGrid").evaluate("e=>e.closest('section').scrollIntoView({block:'center'})")
    shot("products")
    sku = page.locator(".salesGrid tbody small").first.inner_text().split(" · ")[0]
    page.get_by_label("SKU 搜索").fill(sku)
    expect(page.locator(".salesGrid tbody tr")).to_have_count(1)
    with page.expect_download() as download:
        click("导出明细")
    with download.value.path().open(encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
        assert len(rows) == 1 and rows[0]["SKU"] == sku

    assert page.goto(base + "/bi/profit").ok
    expect(page.locator(".profitKpis button")).to_have_count(3)
    shot("profit")
    end = date.fromisoformat(page.get_by_label("结束日期").input_value())
    page.get_by_label("开始日期").fill(str(end - timedelta(days=2)))
    expect(page.locator(".profitKpis")).not_to_contain_text("接口未接入")
    shot("profit-compare")
    sales, net, margin = page.locator(".profitKpis b").all_inner_texts()
    costs = [Decimal(x.replace(",", "")) for x in page.locator(".profitBody p b").all_inner_texts()]
    assert sum(costs[:-1]) == costs[-1] == Decimal(sales.replace(",", "")) - Decimal(net.replace(",", ""))
    page.locator(".profitKpis button").last.click()
    expect(page.locator(".profitBody h2").first).to_contain_text("净利率趋势")
    expect(page.locator(".finance details table")).not_to_be_visible()
    page.locator(".finance summary").click()
    expect(page.locator(".finance details table")).to_be_visible()
    assert not errors, errors
    browser.close()
    print("Navigation, traffic, grouped details, CSV and profit PASS")
