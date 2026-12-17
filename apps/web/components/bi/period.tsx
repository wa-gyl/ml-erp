import { useState } from "react"
import { dateAt, day, fmt } from "@/lib/bi"

export const missing = "接口未接入"
export function shift(d: string, n: number) {
  return new Date(Date.parse(d) + day * n).toISOString().slice(0, 10)
}
export function usePeriod(title: string) {
  const [mode, set] = useState(7)
  const [from, start] = useState(dateAt(-6)),
    [to, end] = useState(dateAt())
  const length = (Date.parse(to) - Date.parse(from)) / day + 1
  const dates = Array.from({ length: length * 2 }, (_, i) => shift(to, i - length * 2 + 1))
  const picker = (
    <div className="title6">
      <h1 className="mr-3">{title}</h1>
      <small>统计日期</small>
      {[7, 14, 30, 0].map((n) => (
        <button
          className="btn6"
          key={n}
          aria-pressed={mode === n}
          onClick={() => {
            set(n)
            if (n) {
              start(dateAt(1 - n))
              end(dateAt())
            }
          }}
        >
          {n ? "近" + n + "天" : "自定义"}
        </button>
      ))}
      {mode ? (
        <span>
          {from} 至 {to}
        </span>
      ) : (
        <>
          <input
            type="date"
            aria-label="开始日期"
            value={from}
            max={to}
            min={shift(to, -365)}
            onChange={(e) => {
              if (e.target.validity.valid && e.target.value) start(e.target.value)
            }}
          />
          至
          <input
            type="date"
            aria-label="结束日期"
            value={to}
            min={from}
            max={dateAt() < shift(from, 365) ? dateAt() : shift(from, 365)}
            onChange={(e) => {
              if (e.target.validity.valid && e.target.value) end(e.target.value)
            }}
          />
        </>
      )}
      <small>
        对比期　{dates[0]} 至 {dates[length - 1]}
      </small>
      <small className="push6">巴西时间 UTC-3</small>
    </div>
  )
  return { picker, dates, from, to, length }
}
export type Period = ReturnType<typeof usePeriod>
export function Stats({
  labels,
  values,
  previous,
  money = [],
}: {
  labels: string[]
  values: (number | null)[]
  previous?: (number | null)[]
  money?: number[]
}) {
  return (
    <div className="box6 whStats">
      {labels.map((label, i) => {
        const n = values[i],
          p = previous?.[i],
          delta = n != null && p ? (n / p - 1) * 100 : null
        return (
          <div key={label}>
            {label}
            <strong className={n == null ? "na" : ""}>
              {n == null ? missing : fmt(n, money.includes(i))}
            </strong>
            {previous && (
              <small>
                环比上期　
                <span className={delta == null ? "" : delta > 0 ? "green6" : delta < 0 ? "red6" : ""}>
                  {delta == null
                    ? p === 0
                      ? "—"
                      : missing
                    : (delta > 0 ? "+" : "") + delta.toFixed(1) + "%"}
                </span>
              </small>
            )}
          </div>
        )
      })}
    </div>
  )
}
