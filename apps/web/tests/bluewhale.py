"""Run against the built web server in demo mode."""
import os
from decimal import Decimal
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

base = os.getenv("BASE_URL", "http://127.0.0.1:8080")
screens = Path(__file__).resolve().parents[3] / "docs/screenshots"


def amount(text):
    return Decimal(text.replace(",", ""))


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1280, "height": 800}, color_scheme="light")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: errors.append(r.url) if r.method != "GET" or not r.url.startswith(base + "/") else None)

    def shot(name):
        page.evaluate("document.fonts.ready")
        page.screenshot(path=screens / f"bluewhale-{name}.png", animations="disabled")

    def click(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def go(name):
        page.locator(".biRail").get_by_role("link", name=name, exact=True).click()
        expect(page.locator(".workspaceTabs .current")).to_contain_text(name)
        page.evaluate("window.scrollTo(0,0)")

    assert page.goto(base).ok
    expect(page.locator(".biRail")).not_to_contain_text("今日行动台")
    expect(page.locator(".actionTiles a")).to_have_count(3)
    rows = page.locator("main tbody tr")
    stats = page.locator(".whStats strong")
    for days in (7, 14, 30):
        click(f"近{days}天")
        expect(rows).to_have_count(days)
        sales = sum(map(amount, rows.locator("td:nth-child(3)").all_text_contents()))
        assert sales == amount(stats.first.inner_text())
        if days == 7:
            week = sales
            shot("overview")
            page.locator("a[href='#today']").click()
            shot("today")
    click("近7天")
    click("商品分析")
    go("商品分析")
    expect(rows).to_have_count(10)
    assert amount(stats.nth(4).inner_text()) == week
    shot("products")
    for group in ("按父体", "按familyID"):
        click(group)
        expect(rows).to_have_count(9)
        assert sum(map(amount, rows.locator("td:nth-child(5)").all_text_contents())) == week
        assert sum(map(int, page.locator(".whBands div").evaluate_all("els=>els.map(e=>e.firstChild.textContent)"))) == 9
    click("近30天")
    expect(stats.nth(4)).to_have_text(f"{sales:,.2f}")
    click("自定义")
    page.get_by_label("开始日期").fill(page.get_by_label("结束日期").input_value())
    page.locator("[name=search]").fill("HL-AU-001")
    click("查询")
    expect(rows).to_have_count(1)
    click("自定义指标")
    with page.expect_download():
        click("导出明细")
    click("重置")
    expect(rows).to_have_count(9)
    go("售前消息")
    click("库存确认")
    expect(page.locator("blockquote").last).to_contain_text("estoque")
    shot("presales")
    go("投诉情况")
    expect(rows).to_have_count(4)
    shot("claims")
    click("超时")
    expect(rows).to_have_count(1)
    rows.get_by_text("查看工单").click()
    expect(page.locator(".caseRow")).to_have_count(1)
    expect(page.locator(".caseRow")).to_contain_text("Rafael Costa")
    shot("aftersales")
    go("总结")
    expect(stats.nth(2)).to_have_text("4")
    shot("summary")
    click("关闭总结")
    expect(page.locator(".workspaceTabs .current")).to_contain_text("售后消息")
    assert not errors, errors
    print("Bluewhale overview, actions, products, inbox, complaints, linked ticket, summary, tabs PASS")
    if os.getenv("OWNER_PASSWORD"):
        page = browser.new_page(viewport={"width": 1280, "height": 800})
        assert page.goto(base).ok
        page.locator(".demoTag").click()
        page.locator("[name=password]").fill(os.environ["OWNER_PASSWORD"])
        click("登录并读取")
        expect(page.locator(".demoTag")).to_contain_text("本地 API")
        click("近30天")
        daily = page.locator(".whTable tbody tr")
        expect(daily).to_have_count(30)
        values = daily.locator("td:nth-child(3)").all_text_contents()
        revenue = sum(amount(v) for v in values if v != "接口未接入")
        assert revenue > 0
        expect(page.locator(".whStats strong").first).to_have_text(f"{revenue:,.2f}")
        expect(page.locator(".whStats strong").nth(1)).to_have_text("接口未接入")
        click("商品分析")
        go("商品分析")
        click("近30天")
        expect(page.locator(".whStats strong").nth(4)).to_have_text(f"{revenue:,.2f}")
        expect(page.locator("tbody tr")).to_have_count(9)
        detail = page.locator("tbody tr td:nth-child(5)").all_text_contents()
        assert sum(amount(v) for v in detail if v != "接口未接入") == revenue
        print("Owner mode, 30-day overview = SKU rows, missing fields PASS", revenue)
    browser.close()
