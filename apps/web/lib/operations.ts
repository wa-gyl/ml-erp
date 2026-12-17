import { readMock } from "./adapter"
export const queueNames = ["待分配", "待开票", "待发货", "待打单", "待揽收", "已发货", "已搁置", "分配结果"]
export const queuePaths = ["assign", "invoice", "pending", "print", "pickup", "shipped", "held", "allocated"]
export const stockViews = [
  ["库存大盘", "/inventory/overview"],
  ["库存清单", "/inventory"],
  ["库存盘点", "/inventory/count"],
  ["库存流水", "/inventory/ledger"],
  ["库存同步", "/inventory/sync"],
]
const initial = readMock("orders")
export type Step = { action: string; at: string; failed: boolean }
export type Order = Omit<(typeof initial)[number], "task"> & {
  invoiceState?: string
  printState?: string
  task?: string
  street?: string
  pushed?: boolean
  label?: boolean
  steps?: Step[]
}
export function orderList(changes: Record<string, Partial<Order>>): Order[] {
  return initial.map((o) => ({ ...o, ...changes[o.id] }))
}

export type Pair = (typeof import("../mocks/mapping.json"))[number]
export function pairState(p: Pair, links: Pair[]) {
  if (!p.unit) return "未映射"
  return links.some((r) => r.sku !== p.sku && p.unit === r.unit && r.source === p.source) ? "冲突" : "已配对"
}
