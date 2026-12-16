import type { Change, Metrics } from "../ads"

type Reason =
  | "LOSS_LIMIT" | "OVER_BUDGET" | "WATCH_EXPIRED" | "CTR_STOP" | "CVR_STOP" | "FULFILLMENT_RISK"
  | "ACOS_OVER_TARGET"
  | "SPEND_NO_ORDER"
  | "HIGH_IMP_LOW_CTR"
  | "CLICK_NO_CONVERT"
  | "BUDGET_UNUSED"
  | "LOW_STOCK"
  | "OUT_OF_STOCK"
  | "ORDER_EXPIRING_OR_OVERDUE"
  | "BUFFERING_BLOCKED"
  | "PUSH_FAILED"
  | "ADDRESS_MISSING"
  | "NOT_MAPPED"
  | "STOCK_SHORT"
  | "INVOICE_FAILED"
  | "LABEL_REJECTED"
type Evidence = { field: string; value: number | string; benchmark: number | string }
export type Insight<A extends string = string> = {
  id: string
  objectType: "活动" | "SKU" | "订单"
  object: string
  reasonCode: Reason
  severity: "critical" | "warning" | "info"
  evidence: Evidence[]
  suggestedAction: { action: A; button: string }[]
  estimatedImpact: string
  priority: number
  message: string
}
const fact = (field: string, value: number | string, benchmark: number | string) => ({
  field,
  value,
  benchmark,
})
function insight<A extends string>(
  objectType: Insight["objectType"],
  object: string,
  reasonCode: Reason,
  severity: Insight["severity"],
  priority: number,
  message: string,
  evidence: Evidence[],
  action: A,
  estimatedImpact: string,
  button: string = action,
): Insight<A> {
  return {
    id: [objectType, object, reasonCode].join(":"),
    objectType,
    object,
    reasonCode,
    severity,
    priority,
    message,
    evidence,
    suggestedAction: [{ action, button }],
    estimatedImpact,
  }
}
export const byPriority = (a: { priority: number }, b: { priority: number }) => b.priority - a.priority
const target = 15
const money = (c: number) =>
  "R$ " + (c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
type AdFacts = Pick<Metrics, "spend" | "sales" | "orders" | "impressions" | "clicks" | "budget"> & {
  campaign: string
  strategy: string
  paused: boolean
  available: number
}
export function adRules(f: AdFacts) {
  const { spend, sales, orders, impressions, clicks, budget, paused } = f
  const excess = Math.max(0, spend * 100 - sales * target) / 100
  const findings: Insight<Change["action"]>[] = []
  function add(
    code: Reason,
    message: string,
    evidence: Evidence[],
    action: Change["action"],
    impact: string,
    severity: Insight["severity"] = "warning",
  ) {
    findings.push(
      insight("活动", f.campaign, code, severity, excess, message, evidence, action, impact, action),
    )
  }
  if (paused || f.strategy !== "稳定盈利") return { findings, issue: undefined, highCost: false, priority: 0, projected: 0, spend, sales }
  if (spend > 0 && !orders)
    add(
      "SPEND_NO_ORDER",
      "花了钱没单",
      [fact("花费", spend, 0), fact("订单", orders, 1)],
      "暂停",
      "超目标花费 " + money(excess),
      "critical",
    )
  else if (sales > 0 && spend * 100 > sales * target)
    add(
      "ACOS_OVER_TARGET",
      "ACOS " + ((100 * spend) / sales).toFixed(2) + "% 超目标",
      [fact("ACOS (%)", (100 * spend) / sales, target), fact("花费", spend, (sales * target) / 100)],
      "调竞价",
      "超目标花费 " + money(excess),
    )
  if (findings[0]?.reasonCode === "ACOS_OVER_TARGET")
    findings[0].suggestedAction.push({ action: "暂停", button: "暂停" })
  if (impressions >= 10000 && clicks * 100 < impressions)
    add(
      "HIGH_IMP_LOW_CTR",
      "高曝光、点击率低",
      [fact("展现", impressions, 10000), fact("CTR (%)", (100 * clicks) / impressions, 1)],
      "改主图",
      "点击增量未接入",
    )
  if (clicks >= 20 && !orders)
    add(
      "CLICK_NO_CONVERT",
      "有点击未成交",
      [fact("点击", clicks, 20), fact("订单", orders, 1)],
      "改售价",
      "销售影响未接入",
    )
  if (spend < budget)
    add(
      "BUDGET_UNUSED",
      "预算未花完",
      [fact("花费", spend, budget)],
      "改预算",
      "未使用 " + money(budget - spend),
      "info",
    )
  const issue = findings.find((x) => x.severity !== "info")
  const highCost = issue?.reasonCode === "SPEND_NO_ORDER" || issue?.reasonCode === "ACOS_OVER_TARGET"
  return { findings, issue, highCost, priority: excess, projected: highCost ? excess : 0, spend, sales }
}
export function adConclusion(items: ReturnType<typeof adRules>[], length: number, filtered: boolean) {
  const issues = items.filter((x) => (filtered ? x.highCost : x.issue))
  const spend = items.reduce((n, x) => n + x.spend, 0),
    sales = items.reduce((n, x) => n + x.sales, 0)
  const delta = spend * 100 - sales * target
  const overall = sales
    ? (delta > 0 ? "整体超目标" : "整体达标") +
      "，ACOS " +
      ((100 * spend) / sales).toFixed(2) +
      "% " +
      (delta > 0 ? "高于" : delta === 0 ? "等于" : "低于") +
      "目标 " +
      target +
      "%"
    : "暂无广告销售额，ACOS 无法计算"
  if (!issues.length) return overall + "，没有在投活动需要处理。"
  const extra = (issues.reduce((n, x) => n + x.projected, 0) * 30) / length
  const count = issues.filter((x) => x.highCost).length
  return (
    overall +
    "。" +
    issues.length +
    " 条在投活动" +
    (count === issues.length ? "超目标或花费无单" : "需要检查") +
    "，预计每 30 天超目标花费 " +
    money(extra) +
    "。"
  )
}
export function stockRule(sku: string, warehouse: string, available: number, safety: number) {
  if (available > 1 && available >= safety) return
  const out = available <= 0
  return insight(
    "SKU",
    sku + " · " + warehouse,
    out ? "OUT_OF_STOCK" : "LOW_STOCK",
    out ? "critical" : "warning",
    Math.max(2, safety) - available,
    out ? "缺货" : "低库存",
    [fact("可用库存", available, Math.max(2, safety))],
    "补货",
    "补至安全线需 " + (Math.max(2, safety) - available) + " 件",
  )
}
export const urgentMinutes = 120
type OrderFacts = {
  id: string
  active: boolean
  minutes: number
  buffering: boolean
  allowed: string
  addressMissing?: boolean
  available: number
  qty: number
  mapped: boolean
  failure?: string
  next: string
}
export function orderRules(f: OrderFacts) {
  const priority = -f.minutes
  const findings: Insight[] = []
  function add(code: Reason, message: string, e: Evidence, button: string) {
    findings.push(insight("订单", f.id, code, "critical", priority, message, [e], button, "解除履约卡点"))
  }
  if (f.active) {
    if (f.buffering)
      add(
        "BUFFERING_BLOCKED",
        f.allowed + " 前不能开票，等待平台放行",
        fact("允许开票", f.allowed, "平台放行时间"),
        "等待放行",
      )
    if (f.addressMissing) add("ADDRESS_MISSING", "收件地址缺失，请补齐", fact("地址", 0, 1), "补地址")
    if (f.available < f.qty)
      add("STOCK_SHORT", "库存不足，请改仓或补货", fact("可用库存", f.available, f.qty), "改仓")
    if (!f.mapped) add("NOT_MAPPED", "仓库 SKU 未映射或冲突", fact("配对", 0, 1), "去配对")
    if (f.failure === "推仓失败")
      add("PUSH_FAILED", "推仓失败 · 仓库未响应", fact("推仓", f.failure, "已推仓"), "重试")
    if (f.failure === "开票失败")
      add("INVOICE_FAILED", "开票失败 · 发票验证未通过", fact("发票", f.failure, "已开票"), "重试")
    if (f.failure === "平台拒绝")
      add("LABEL_REJECTED", "平台拒绝面单，请重试", fact("面单", f.failure, "已取面单"), "重试")
  }
  const blocker = findings[0]
  const button = blocker?.suggestedAction[0].button ?? f.next
  const urgent = f.active && f.minutes <= urgentMinutes
  if (urgent)
    findings.push(
      insight(
        "订单",
        f.id,
        "ORDER_EXPIRING_OR_OVERDUE",
        f.minutes <= 0 ? "critical" : "warning",
        priority,
        f.minutes <= 0 ? "已超时" : "即将超时",
        [fact("剩余分钟", f.minutes, urgentMinutes)],
        button,
        "降低延迟发货风险",
      ),
    )
  return { priority, findings, button, urgent, reason: blocker?.message ?? "" }
}
type Decision = ReturnType<typeof orderRules> & { id: string }
export function orderConclusion(rows: Decision[]) {
  const first = rows.find((x) => x.findings.length)
  if (!first) return rows.length ? "当前筛选没有履约风险" : "当前筛选没有订单"
  return "先处理 " + first.id + " · " + first.findings[0].message + "，下一步" + first.button + "。"
}
export function homeConclusion(urgent: Decision[], stock: Insight[], ads: Insight[], other: boolean) {
  if (urgent.length) return orderConclusion(urgent)
  const item = stock[0] ?? ads[0]
  if (item)
    return "优先检查 " + item.object + " · " + item.message + "，建议" + item.suggestedAction[0].button + "。"
  return other ? "暂无紧急事项，可查看其他待办" : "今天没有需要处理的"
}
