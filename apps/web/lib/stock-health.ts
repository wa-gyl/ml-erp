import { stockRule, byPriority } from "./insights/rules"
import { readMock } from "./adapter"
export const stock = readMock("stock")
export const defaultRules = Object.fromEntries(stock.map((x) => [x.warehouse, { days: 14, min: 3 }]))
export function safetyOf(r: (typeof stock)[number], rules: typeof defaultRules) {
  const rule = rules[r.warehouse] ?? defaultRules[r.warehouse]
  return Math.max(Math.round((r.sales[1] * rule.days) / 7), rule.min)
}
export function stockHealth(rules: typeof defaultRules) {
  return Array.from(new Set(stock.map((r) => r.sku))).map((sku) => {
    const rows = stock.filter((r) => r.sku === sku)
    const available = rows.reduce((n, r) => n + r.available, 0)
    const findings = rows
      .flatMap((r) => stockRule(sku, r.warehouse, r.available, safetyOf(r, rules)) ?? [])
      .sort(byPriority)
    return { sku, available, low: !!findings.length, findings, rows }
  })
}
