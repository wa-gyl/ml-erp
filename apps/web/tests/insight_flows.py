"""Verify visible rule scope and cancellation on a fresh local demo session."""
import os
from playwright.sync_api import sync_playwright, expect

base = os.getenv("BASE_URL", "http://localhost:3000")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    note = page.locator(".ruleNote")
    requests = []
    page.on("request", lambda r: requests.append(r.url) if not r.url.startswith(base + "/") else None)

    for path in ("/", "/bi/ads", "/orders"):
        assert page.goto(base + path).status == 200
        expect(note.locator(".pill6")).to_have_text("规则")
        summary = note.locator("summary")
        expect(summary).to_contain_text("未接入")
        summary.click()
        expect(note).to_contain_text("未连接模型")
        summary.click()
        if path == "/":
            counts = list(map(int, page.locator(".actionTiles strong").all_inner_texts()))
        if path == "/bi/ads":
            expect(page.locator(".issueAd")).to_have_count(counts[2])
            expect(page.locator(".issueAd").filter(has_text="台灯")).to_have_count(0)
            page.get_by_text("查看全部优化对象", exact=True).click()
            lamp = page.locator(".adObjects tr").filter(has_text="台灯")
            lamp.get_by_text("复盘/恢复").click()
            expect(page.locator("dialog")).not_to_contain_text("改售价")
            page.keyboard.press("Escape")
            for n in (7, 14, 30):
                page.get_by_text(f"近{n}天", exact=True).click()
                expect(note).to_contain_text("整体")
                count = page.locator(".issueAd").count()
                assert count <= 5
                expect(note).to_contain_text(f"{count} 条在投活动")

    assert not requests, requests
    page.goto(base + "/orders?risk=urgent")
    rows = page.locator(".jobTable tbody tr")
    expect(rows).to_have_count(counts[0])
    second_id = rows.nth(1).locator("td").nth(1).inner_text()
    search = page.get_by_label("搜索订单")
    search.fill(second_id)
    expect(rows).to_have_count(1)
    expect(note).to_contain_text(second_id)
    search.fill("NO-MATCH")
    expect(note).to_contain_text("没有订单")

    page.goto(base + "/orders/pending")
    page.get_by_label("全选订单").check()
    ship = page.get_by_text("批量发货", exact=True)
    page.once("dialog", lambda d: d.dismiss())
    ship.click()
    assert page.evaluate("localStorage.getItem('v6.orders')") is None
    expect(page.locator(".result6")).to_have_count(0)
    page.once("dialog", lambda d: d.accept())
    ship.click()
    expect(page.locator(".result6")).to_be_visible()
    saved = page.evaluate("JSON.parse(localStorage.getItem('v6.orders'))")
    assert {v["steps"][-1]["failed"] for v in saved.values()} == {True, False}
    browser.close()
    print("Rule scope, offline advisor, cancellation and local history PASS")
