export const stockViews = [
  ["库存大盘", "/inventory/overview"],
  ["库存清单", "/inventory"],
  ["库存盘点", "/inventory/count"],
  ["库存流水", "/inventory/ledger"],
  ["库存同步", "/inventory/sync"],
  ["商品列表", "/pricing"],
  ["配对管理", "/pricing/mapping"],
]
export type Pair = (typeof import("../mocks/mapping.json"))[number]
export function pairState(p: Pair, links: Pair[]) {
  if (!p.unit) return "未映射"
  return links.some((r) => r.sku !== p.sku && p.unit === r.unit && r.source === p.source) ? "冲突" : "已配对"
}
