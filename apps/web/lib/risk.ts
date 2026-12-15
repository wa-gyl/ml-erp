import { useState, useEffect } from "react"
import { useLocal } from "./local"
import { Order, orderList, pairState, Pair } from "./operations"
import { readMock } from "./adapter"
import { stock } from "./stock-health"
import { brt } from "./demo"

export const risks = ["今日到期", "即将超时", "已超时", "Buffering", "缺货", "开票失败", "推仓失败"]
export const active = (o: Order) => o.queue !== 5 && o.queue !== 6
export function inspect(o: Order, base: number, now: number, pairs: Pair[]) {
  const deadline = base + o.deadline * 1000
  const minutes = Math.ceil((deadline - now) / 60000)
  const row = stock.find((x) => x.warehouse === o.warehouse && x.sku === o.sku)
  const available = row?.available ?? 0
  const link = pairs.find((x) => x.sku === o.sku && x.source === o.warehouse)
  const mapped = !!link && pairState(link, pairs) === "已配对" && link.unit === row?.unit
  const allowed = base + 86400000
  const buffering = o.tag === "Buffering" && now < allowed
  const short = available < o.qty
  const reason = buffering
    ? brt(allowed).slice(5).replace("-", "/") + " 前不能开票，等待平台放行"
    : o.addressMissing
      ? "收件地址缺失，请补齐"
      : short
        ? "库存不足，请改仓或补货"
        : !mapped
          ? "仓库 SKU 未映射或冲突"
          : o.failure === "推仓失败"
            ? "推仓失败 · 仓库未响应"
            : o.failure === "开票失败"
              ? "开票失败 · 发票验证未通过"
              : o.failure === "平台拒绝"
                ? "平台拒绝面单，请重试"
                : ""
  const flags = [
    brt(deadline).slice(0, 10) === brt(now).slice(0, 10),
    minutes > 0 && minutes <= 120,
    minutes <= 0,
    buffering,
    short,
    o.failure === "开票失败",
    o.failure === "推仓失败",
  ]
  return {
    ...o,
    eta: o.etaDays ? brt(base + o.etaDays * 86400000).slice(0, 10) : undefined,
    minutes,
    deadlineAt: deadline,
    available,
    mapped,
    buffering,
    short,
    reason,
    flags,
    allowed,
  }
}
export type Job = ReturnType<typeof inspect>
export function useJobs() {
  const [changes, save] = useLocal<Record<string, Partial<Order>>>("v6.orders", {})
  const [pairs] = useLocal("p2.mapping", readMock("mapping"))
  const [clock, set] = useState({ base: 0, now: 0 })
  useEffect(() => {
    const now = Date.now()
    const base = Number(localStorage.getItem("v6.anchor")) || now
    localStorage.setItem("v6.anchor", String(base))
    const update = () => set({ base, now: Date.now() })
    update()
    const timer = setInterval(update, 10000)
    return () => clearInterval(timer)
  }, [])
  const jobs = orderList(changes)
    .map((o) => inspect(o, clock.base, clock.now, pairs))
    .sort((a, b) => a.minutes - b.minutes)
  const counts = risks.map((_, i) => jobs.filter((j) => active(j) && j.flags[i]).length)
  return { jobs, counts, changes, save, ...clock }
}
export function remaining(j: Job) {
  const m = Math.abs(j.minutes)
  return (j.minutes <= 0 ? "超时 " : "剩余 ") + Math.floor(m / 60) + " 时 " + (m % 60) + " 分"
}
