"""Run against a local production build with Python Playwright and Chromium."""
import os
from datetime import date, timedelta
from decimal import Decimal

from playwright.sync_api import expect, sync_playwright


def number(text):
    return Decimal(text.replace(",", "").strip("%"))


def custom(page, start, end):
    page.get_by_text("自定义", exact=True).click()
    page.get_by_label("开始日期").fill(start)
    page.get_by_label("结束日期").fill(end)
    page.get_by_text("应用", exact=True).click()


def check_period(page, days):
    table = page.locator(".adDaily tbody tr")
    expect(table).to_have_count(days)
    rows = table.evaluate_all("rs => rs.map(r => Array.from(r.cells, c => c.innerText))")
    start = date.fromisoformat(rows[0][0])
    assert [r[0] for r in rows] == [(start + timedelta(days=i)).isoformat() for i in range(days)]
    spend, sales, orders = [sum(number(r[i]) for r in rows) for i in (1, 2, 3)]
    cards = page.locator(".trafficKpis")
    actual = cards.locator("b").all_inner_texts()
    assert [number(actual[i]) for i in (2, 1)] == [spend, sales]
    assert abs(number(actual[12]) - sales / spend) <= Decimal("0.005")
    assert abs(number(actual[11]) - 100 * spend / sales) <= Decimal("0.005")
    assert sum(map(number, page.locator(".salesGrid tbody td:nth-child(12)").all_inner_texts())) == orders
    previous = cards.locator("button").evaluate_all("ds => ds.map(d => d.title.slice(3).split(' · ')[0])")
    custom(page, (start - timedelta(days=days)).isoformat(), (start - timedelta(days=1)).isoformat())
    assert cards.locator("b").all_inner_texts() == previous
    print(days, spend, sales, orders, "PASS")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    page.goto(os.getenv("BASE_URL", "http://localhost:3000") + "/bi/ads")
    expect(page.locator(".trafficKpis b:visible")).to_have_count(16)
    assert 0 < page.locator(".issueAd:visible").count() <= 5
    expect(page.locator(".adDaily:visible")).to_have_count(0)
    page.get_by_text("看逐日明细", exact=True).click()
    check_period(page, 30)
    for n in (7, 14, 30):
        page.get_by_text(f"近{n}天", exact=True).click()
        check_period(page, n)
    for n in (9, 1):
        custom(page, "2025-07-01", f"2025-07-0{n}")
        check_period(page, n)
    browser.close()
