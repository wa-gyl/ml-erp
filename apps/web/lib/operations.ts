import { readMock } from "./adapter"
export const queueNames = ["待分配", "待开票", "待发货", "待打单", "待揽收", "已发货", "已搁置"]
export const queuePaths = ["assign", "invoice", "pending", "print", "pickup", "shipped", "held"]
export const stockViews = [
  ["库存大盘", "/inventory/overview"],
  ["库存清单", "/inventory"],
  ["库存盘点", "/inventory/count"],
  ["库存流水", "/inventory/ledger"],
  ["库存同步", "/inventory/sync"],
  ["商品列表", "/pricing"],
  ["配对管理", "/pricing/mapping"],
]
const initial = readMock("orders")
export type Order = (typeof initial)[number]
export function orderList(
  changes: Record<string, Partial<Order>>,
  records: Record<string, { ncm: string | null }>,
) {
  return initial.map((o) => {
    const item = { ...o, ...changes[o.id] }
    if (item.queue === 1 && !records[item.sku]?.ncm) item.queue = 0
    return item
  })
}

export type Pair = (typeof import("../mocks/mapping.json"))[number]
export function pairState(p: Pair, links: Pair[]) {
  if (!p.unit) return "未映射"
  return links.some((r) => r.sku !== p.sku && p.unit === r.unit && r.source === p.source) ? "冲突" : "已配对"
}
