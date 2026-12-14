import D from "decimal.js"
import rates from "@/mocks/rates.json"
import type { Product } from "./adapter"

export function quote(p: Product) {
  const [l, w, h, n] = p.carton
  if (
    ![p.weight, ...p.box, ...p.carton].every((v) => v > 0 && Number.isFinite(v)) ||
    !Number.isInteger(n) ||
    p.cost < 0 ||
    !Number.isFinite(p.cost)
  )
    throw Error("请检查成本、重量、尺寸和装箱数")
  const row = rates.delivery.find((r) => r[0] >= p.weight)
  if (!row) throw Error("超出尾程表范围")
  const packing = new D(rates.packing.find((r) => r[0] >= p.weight)![1]).mul("0.80")
  const freight = new D(l).times(w).times(h).div(1e6).div(n).times(1100).times("5.40")
  const fixed = new D(p.cost).mul("0.80").add(packing).add(freight)
  const divisor = new D(".71").minus(new D(p.targetMargin).div(100))
  let tier = 2
  for (let step = 0; step < 3; step++) {
    const delivery = new D(tier === 4 ? 8 : row[tier])
    const price = fixed.add(delivery).div(divisor).toDecimalPlaces(2)
    const actual = price.lt(19) ? 1 : price.lt(49) ? 2 : price.lt(79) ? 3 : 4
    if (actual === tier) {
      const profit = price.mul(".71").minus(fixed).minus(delivery)
      return {
        price: price.toNumber(),
        profit: profit.toFixed(2),
        margin: profit.mul(100).div(price).toFixed(1),
        fixed: fixed.toFixed(2),
        packing: packing.toFixed(2),
        delivery: delivery.toFixed(2),
        freight: freight.toFixed(2),
      }
    }
    tier = actual
  }
  throw Error("尾程档位未收敛，请核对运费与成本")
}
