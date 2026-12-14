import mapping from "@/mocks/mapping.json"
import stock from "@/mocks/stock.json"
import orders from "@/mocks/orders.json"
import purchase from "@/mocks/purchase.json"
import customer from "@/mocks/customer.json"
import products from "@/mocks/products.json"
import approvals from "@/mocks/approvals.json"
import workbench from "@/mocks/workbench.json"

export type Product = (typeof products)[number]
export type Audit = {
  sku: string
  old: number
  price: number
  decision: "批准" | "拒绝"
  time: string
  actor: string
}
const data = { products, approvals, workbench, stock, mapping, orders, purchase, customer }
export function historyLog(): Audit[] {
  const records: Audit[] = JSON.parse(localStorage.getItem("p1.audit") || "[]")
  return records.filter((record) => approvals.some((a) => a.sku === record.sku))
}

// TODO: 接 /api/v1，替换本地样例与审批记录。
export function readMock<K extends keyof typeof data>(key: K) {
  return data[key]
}
export function decide(record: Audit) {
  const log = historyLog()
  if (!log.some((item) => item.sku === record.sku)) {
    log.unshift(record)
    localStorage.setItem("p1.audit", JSON.stringify(log))
    window.dispatchEvent(new Event("audit"))
  }
  return log
}

export function product(sku: string) {
  return products.find((p) => p.sku === sku)!
}
