import { useEffect, useState } from "react"
import { request, message, useOperations } from "@/components/local-operations"
import { day, dateAt, sum } from "@/lib/bi"
import products from "@/mocks/products.json"
import orders from "@/mocks/paid-orders.json"
import catalog from "@/mocks/bi.json"
import type { Period } from "./period"

export type Fact = {
  day: string
  qty: number
  sales: string
  visits: number | null
  buyers?: number[]
  refunds?: number
}
export type Product = {
  id: number
  sku: string
  name: string
  photo: number | null
  item: string | null
  family?: string
  variant: string | null
  state: string | null
  ncm: string | null
  history: Fact[]
}
function demo(dates: string[]): Product[] {
  // BRT days before today → paid orders [variant, buyer, units, refunded units].
  const today = Date.parse(dateAt())
  return Array.from({ length: 12 }, (_, id) => {
    const i = id % 9,
      p = products[i]
    const history = dates.flatMap((dayKey) => {
      const records = orders[(today - Date.parse(dayKey)) / day]
      if (!records) return []
      const paid = records.filter((row) => row[0] === id)
      const qty = sum(paid.map((r) => r[2]))
      return [
        {
          day: dayKey,
          qty,
          sales: (qty * catalog.price[i]).toFixed(2),
          visits: null,
          buyers: paid.map((r) => r[1]),
          refunds: sum(paid.map((r) => r[3])),
        },
      ]
    })
    return {
      id,
      sku: p.sku + (id >= 9 ? "-B" : ""),
      name: p.name,
      photo: p.photo,
      family: "F-" + (801 + i),
      item: "MLB" + (380001 + i),
      variant: catalog.colors[id % 8],
      state: "在售",
      ncm: null,
      history,
    }
  })
}
async function load(dates: string[], signal: AbortSignal, invalid: string) {
  const rows = new Map<number, Product>()
  for (let i = dates.length - 1; i >= 0; i -= 7) {
    const batch = await request<{ rows: Product[] }>(
      "ops/products?day=" + dates[i] + invalid,
      undefined,
      signal,
    )
    for (const r of batch.rows) {
      const history = r.history.filter((h) => h.day >= dates[0])
      const existing = rows.get(r.id)
      if (existing) existing.history.push(...history)
      else rows.set(r.id, { ...r, history })
    }
  }
  return [...rows.values()]
}
export function useFacts(period: Period, invalid = "") {
  const local = !!useOperations()
  const key = period.dates.join(",")
  const [result, set] = useState<{ rows?: Product[]; error?: string }>({})
  useEffect(() => {
    const dates = key.split(",")
    if (!local) {
      set(invalid ? { error: "最低销量不能高于最高销量" } : { rows: demo(dates) })
      return
    }
    const controller = new AbortController()
    set({})
    load(dates, controller.signal, invalid)
      .then((rows) => {
        if (!controller.signal.aborted) set({ rows })
      })
      .catch((e) => {
        if (!controller.signal.aborted) set({ error: message(e) })
      })
    return () => controller.abort()
  }, [key, local, invalid])
  return result
}
export const cents = (facts: Fact[]) => sum(facts.map((x) => Math.round(Number(x.sales) * 100)))
