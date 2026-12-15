import mock from "@/mocks/bi.json"
import { readMock } from "./adapter"

export const metrics = [
  "销售数量",
  "销售额 (BRL)",
  "退款数量",
  "退款金额 (BRL)",
  "实际销售数量",
  "实际销售额",
]
export const day = 86400000
export function dateAt(offset = 0) {
  return new Date(Date.now() - 3 * 3600000 + day * offset).toISOString().slice(0, 10)
}
export function fmt(n: number, amount = false) {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: amount ? 2 : 0,
    maximumFractionDigits: amount ? 2 : 0,
  })
}
export const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
const products = readMock("products")
export function records(days: number, seed: number) {
  return Array.from({ length: 60 }, (_, i) => {
    const p = products[i % products.length]
    const sku = p.sku + "-" + String(1 + Math.floor(i / 9)).padStart(2, "0")
    const price = Math.round(mock.price[i % 9] * 100) + Math.floor(i / 9) * 250
    const qty = i >= 48 ? 0 : Math.round((35 / (1 + i / 12) + ((i * 7 + seed) % 6)) * days)
    const refunds = i % 4 === 0 ? Math.ceil(qty * 0.06) : 0
    const net = qty - refunds
    return {
      sku,
      name: p.name,
      photo: p.photo,
      id: "MLB" + (3924612850 + i * 8311),
      family: "F" + (21800 + i),
      parent: "P" + (15000 + i),
      color: mock.colors[i % 8],
      price,
      qty,
      refunds,
      visits: 41 + ((i * 113) % 520) + qty * 8,
      active: i < 55,
      yesterday: {
        active: i < 53,
        price: price + ((i % 3) - 1) * 150 + 35,
        qty: Math.max(0, qty + (i % 5) - 3),
        refunds: i % 5 === 0 ? Math.ceil(qty * 0.08) : 0,
        visits: 37 + ((i * 97) % 480) + qty * 7,
      },
      net,
      last: i < 48 ? i % 3 : i - 44,
      series: mock.today.map((v, j) => (qty ? v * (1 + Math.sin(i + j * 2) * 0.31) : 0)),
      values: [qty, (qty * price) / 100, refunds, (refunds * price) / 100, net, (net * price) / 100],
    }
  })
}
export type Row = ReturnType<typeof records>[number]
export function splitCounts(total: number, weights: number[], money = false) {
  const scale = money ? 100 : 1,
    units = Math.round(total * scale),
    divisor = sum(weights)
  let used = 0
  return weights.map((w, i) => {
    const n =
      i === weights.length - 1 ? units - used : Math.min(units - used, Math.round((units * w) / divisor))
    used += n
    return n / scale
  })
}
