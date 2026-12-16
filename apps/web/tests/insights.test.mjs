import test from "node:test"
import assert from "node:assert/strict"
import {
  adRules,
  adConclusion,
  orderRules,
  orderConclusion,
  homeConclusion,
  stockRule,
  byPriority,
} from "../lib/insights/rules.ts"
import { advisor } from "../lib/insights/advisor.ts"

const ad = (changes) =>
  adRules({
    campaign: "A",
    strategy: "稳定盈利",
    targetRoas: 4,
    spend: 1500,
    sales: 10000,
    orders: 1,
    budget: 1500,
    impressions: 10000,
    clicks: 100,
    available: 2,
    paused: false,
    ...changes,
  })
const order = (changes) => {
  const facts = {
    id: "1",
    active: true,
    minutes: 121,
    allowed: "12/28",
    available: 1,
    qty: 1,
    mapped: true,
    buffering: false,
    next: "开票",
    ...changes,
  }
  return { id: facts.id, ...orderRules(facts) }
}
const stock = (available, safety = 1) => ({
  findings: [stockRule("S", "W", available, safety)].filter(Boolean),
})
const empty = { orders: 0, sales: 0 }
for (const [code, yes, no, values] of [
  ["ROAS_BELOW_TARGET", ad({ spend: 2501 }), ad({ spend:2500 }), [10000/2501, 4]],
  ["SPEND_NO_ORDER", ad({ ...empty, spend: 1 }), ad({ ...empty, spend: 0 }), [1, 0]],
  ["HIGH_IMP_LOW_CTR", ad({ clicks: 99 }), ad({ clicks: 100 }), [10000, 10000]],
  ["CLICK_NO_CONVERT", ad({ ...empty, clicks: 20 }), ad({ ...empty, clicks: 19 }), [20, 20]],
  ["BUDGET_UNUSED", ad({ budget: 1876 }), ad({ budget:1875 }), [1500, 1876]],
  ["LOW_STOCK", stock(1), stock(2), [1, 2]],
  ["OUT_OF_STOCK", stock(0), stock(1), [0, 2]],
  ["ORDER_EXPIRING_OR_OVERDUE", order({ minutes: 120 }), order({}), [120, 120]],
  ["BUFFERING_BLOCKED", order({ buffering: true }), order({}), ["12/28", "平台放行时间"]],
  ["PUSH_FAILED", order({ failure: "推仓失败" }), order({}), ["推仓失败", "已推仓"]],
  ["ADDRESS_MISSING", order({ addressMissing: true }), order({}), [0, 1]],
  ["NOT_MAPPED", order({ mapped: false }), order({}), [0, 1]],
  ["STOCK_SHORT", order({ qty: 2 }), order({}), [1, 2]],
  ["INVOICE_FAILED", order({ failure: "开票失败" }), order({}), ["开票失败", "已开票"]],
  ["LABEL_REJECTED", order({ failure: "平台拒绝" }), order({}), ["平台拒绝", "已取面单"]],
]) {
  test(code + " · boundary and evidence", () => {
    const finding = yes.findings.find((x) => x.reasonCode === code)
    assert.ok(finding?.suggestedAction[0].button)
    const { value, benchmark } = finding.evidence[0]
    assert.deepEqual([value, benchmark], values)
    assert.ok(!no.findings.some((x) => x.reasonCode === code))
  })
}
test("secondary conditions and safety stock", () => {
  assert.equal(ad({ clicks: 5, impressions: 9999 }).issue, undefined)
  assert.equal(ad({ budget: 2000 }).issue, undefined)
  assert.equal(stock(2, 3).findings.length, 1)
  assert.equal(stock(3, 3).findings.length, 0)
  assert.equal(order({ minutes: 0 }).findings[0].message, "已超时")
  assert.equal(order({ active: false, minutes: -10, failure: "推仓失败" }).findings.length, 0)
})
test("one campaign counted once, paused spend excluded from projection", () => {
  const rows = [ad({ clicks: 90 }), ad({ ...empty, spend: 300 }), ad({ spend: 2000, paused: true })].sort(
    byPriority,
  )
  assert.deepEqual(
    rows.map((x) => x.priority),
    [300, 0, 0],
  )
  assert.match(adConclusion(rows, 15, false), /2 条.*R\$ 6\.00/)
  assert.match(adConclusion(rows, 30, true), /1 条.*R\$ 3\.00/)
  assert.match(adConclusion(rows.slice(2), 30, true), /没有/)
})
test("deadline order and scoped summaries", () => {
  const rows = [
    order({ id: "a", minutes: 60 }),
    order({ id: "b", minutes: -5, buffering: true }),
    order({ id: "c" }),
  ].sort(byPriority)
  assert.deepEqual(
    rows.map((x) => x.id),
    ["b", "a", "c"],
  )
  assert.match(orderConclusion(rows), /b.*等待放行/)
  assert.match(orderConclusion(rows.slice(1)), /a.*开票/)
  assert.match(orderConclusion([]), /没有订单/)
  assert.match(homeConclusion([], [], [], false), /今天没有需要处理的/)
  assert.match(homeConclusion([], stock(0).findings, [], false), /缺货/)
})
test("offline advisor leaves rules intact", () => {
  const rows = [order({ failure: "推仓失败" })]
  const before = orderConclusion(rows)
  assert.deepEqual(advisor.advise(rows[0].findings), { status: "未接入" })
  assert.equal(orderConclusion(rows), before)
  assert.match(before, /推仓失败.*重试/)
})

test("paused ads retain historical totals without triggering tasks",()=>{
 const p=ad({...empty,paused:true,clicks:30})
 assert.deepEqual(p.findings,[])
 assert.match(adConclusion([ad({spend:500}),p],30,false),/整体 ROAS 5.00.*没有/)
 assert.match(adConclusion([ad({spend:687})],30,false),/整体 ROAS 14.56.*没有/)
})
test("seller actions match the primary reason",()=>{
 for(const [f,action] of [[{spend:2501,available:0},"调整目标 ROAS"],[empty,"暂停"],[{clicks:99},"改主图"],[{...empty,spend:0},"改售价"]])assert.equal(ad(f).issue.suggestedAction[0].button,action)
})


test("demo never applies profit alerts to cold, clearance or unset campaigns", () => {
  for (const strategy of ["冷启动低价低ROI", "清仓引流", "未设"]) {
    assert.equal(ad({ strategy, spend: 9000 }).issue, undefined)
    assert.equal(ad({ strategy, spend: 1000, orders: 0, sales: 0 }).issue, undefined)
  }
})


test("an absent objective never falls back to an ACOS target", () => {
  assert.deepEqual(ad({targetRoas:null, spend:5000}).findings, [])
  assert.equal(ad({budget:3000}).issue, undefined)
})
