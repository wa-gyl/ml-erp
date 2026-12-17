import { useState } from "react"
import { day, fmt } from "@/lib/bi"
import { missing, shift } from "./period"
import Compare from "./compare"
import "./profit.css"

type Values = Record<string, string | null>
export type ProfitData = {
  start: string
  end: string
  current: Values
  previous: Values
  daily: Record<string, Values>
  costs: Values
}
const metrics = ["销售额", "净利润", "净利率"]
function amount(text?: string | null) {
  return text && text !== "—" ? parseFloat(text) : null
}
export function Profit({ data }: { data: ProfitData | null }) {
  const [metric, set] = useState("净利润")
  if (!data) return <div className="box6 cap6">所选期间暂无收入或成本记录 · {missing}</div>
  const { start, end, current, previous, costs, daily } = data
  const n = (Date.parse(end) - Date.parse(start)) / day + 1
  const series = [0, 1].map((j) =>
    Object.keys(daily)
      .filter((d) => (j ? d < start : d >= start))
      .sort(),
  )
  const offsets = Array.from(
    new Set(
      series.flatMap((dates, j) => dates.map((d) => (Date.parse(d) - Date.parse(start)) / day + j * n)),
    ),
  ).sort((a, b) => a - b)
  const lines = [0, 1].map((j) =>
    offsets.map((offset) => {
      const date = shift(start, offset - j * n)
      return { date, value: amount(daily[date]?.[metric]) }
    }),
  )
  const show = (v: number, k: string) => fmt(v, true) + (k === "净利率" ? "%" : "")
  return (
    <div className="profitMain">
      <div className="profitKpis">
        {metrics.map((k) => {
          const v = amount(current[k]),
            p = amount(previous[k])
          const change =
            v == null || p == null ? null : k === "净利率" ? v - p : p ? ((v - p) * 100) / Math.abs(p) : null
          return (
            <button key={k} aria-pressed={metric === k} onClick={() => set(k)}>
              {k}
              {k !== "净利率" && " (BRL)"}
              <b>{v == null ? missing : show(v, k)}</b>
              <small>
                环比上期　
                {change == null ? (
                  p === 0 ? (
                    "—"
                  ) : (
                    missing
                  )
                ) : (
                  <span style={{ color: change < 0 ? "#b8433a" : "#08765d" }}>
                    {change > 0 ? "+" : ""}
                    {fmt(change, true)}
                    {k === "净利率" ? " 个百分点" : "%"}
                  </span>
                )}
              </small>
            </button>
          )
        })}
      </div>
      <div className="profitBody">
        <div>
          <h2>
            {metric}趋势 <small>按登记日 · 仅含已登记金额</small>
            <small className="ml-auto text-blue-600">● 本期　┄ 上期</small>
          </h2>
          <Compare series={lines} format={(v) => show(v, metric)} />
          <small>
            {start} 至 {end}　对比 {shift(start, -n)} 至 {shift(start, -1)}
          </small>
        </div>
        <div>
          <h2>
            成本与退款 <small>BRL</small>
          </h2>
          {Object.entries(costs).map(([label, v]) => (
            <p key={label}>
              {label}
              <b>{v == null ? missing : fmt(+v, true)}</b>
            </p>
          ))}
          <p>
            合计
            <b>{current["总成本及退款"] == null ? missing : fmt(Number(current["总成本及退款"]), true)}</b>
          </p>
        </div>
      </div>
    </div>
  )
}
