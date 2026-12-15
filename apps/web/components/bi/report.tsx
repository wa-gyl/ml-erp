"use client"
import { useState, useEffect, useMemo } from "react"
import { usePathname } from "next/navigation"
import { ChevronLeft, ChevronRight, Pin, CircleHelp, Clock3, Info } from "lucide-react"
import { useLocal } from "@/lib/local"
import { titles } from "@/lib/bi-nav"
import { metrics, dateAt, day, fmt, records, sum, splitCounts } from "@/lib/bi"
import mock from "@/mocks/bi.json"
import { CardPin } from "./pin"
import { Chart } from "./chart"
import { Details } from "./details"
import "./report.css"

export function Help({ text }: { text: string }) {
  return (
    <button className="biHelp" title={text} aria-label={text}>
      <CircleHelp size={14} />
    </button>
  )
}
function Clock() {
  const [time, set] = useState("")
  useEffect(() => {
    const update = () => set(new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }))
    update()
    const id = setInterval(update, 1000)
    return () => clearInterval(id)
  }, [])
  return (
    <span className="biClock">
      <Clock3 size={14} />
      巴西时间 (UTC-3) <time>{time}</time>
    </span>
  )
}
function shift(d: string, n: number) {
  return new Date((Date.parse(d) || 0) + day * n).toISOString().slice(0, 10)
}
const changes = ["环比昨日同时段", "环比昨日", "同比上周同期"]
const ratios = [
  [0.86, 1.09, 0.74],
  [0.82, 1.13, 0.87],
  [1.23, 1.45, 0.91],
  [1.08, 1.36, 0.8],
]
export function Report({ slug }: { slug: string }) {
  const live = slug === "realtime",
    history = slug === "history",
    trading = live || history
  const path = usePathname()
  const [pinned, pin] = useLocal<string[]>("bi.pinned", [])
  const fixed = pinned.includes(path)
  const [metric, choose] = useState(0)
  const [offset, rotate] = useState(0)
  const [byStore, store] = useState(false)
  const [range, period] = useState(live ? 1 : 7)
  const [start, from] = useState(dateAt(-6)),
    [end, to] = useState(dateAt())
  const [search, query] = useState("")
  const days = live ? 1 : Math.round((Date.parse(end) - Date.parse(start)) / day) + 1
  const valid = days > 0 && days <= 366
  const count = valid ? days : 1
  const seed = live ? 0 : Math.floor(Date.parse(start) / day) || 0
  const rows = useMemo(() => records(count, seed), [count, seed])
  const names = trading ? metrics : mock.reports[slug as keyof typeof mock.reports] || mock.reports.overview
  const amount = (i: number) =>
    trading ? i % 2 === 1 : names[i].includes("BRL") || slug === "profit" || (slug === "full" && i < 4)
  const totals = metrics.map((_, i) => sum(rows.map((r) => r.values[i])))
  const sample = mock.samples[slug as keyof typeof mock.samples]
  const values = trading
    ? totals
    : names.map((_, i) => {
        const factor = [1, 0.28, 0.12, 0.19, 0.08, 0.33][i]
        if (slug === "profit") return totals[1] * factor
        if (slug === "overview")
          return [
            totals[1],
            Math.round(totals[0] * 0.83),
            Math.round(totals[0] * 0.76),
            totals[4],
            totals[2],
            totals[1] / Math.round(totals[0] * 0.83),
          ][i]
        return Math.round((sample?.[i] || 0) * count * 100) / 100
      })
  const comparisons = values.map((v, i) =>
    (live ? ratios[i % 4] : [0.82 + (i % 3) * 0.13]).map((f) => Number((v * f).toFixed(amount(i) ? 2 : 0))),
  )
  if (trading)
    for (const i of [4, 5]) comparisons[i] = comparisons[i - 4].map((v, j) => v - comparisons[i - 2][j])
  const total = values[metric],
    prev = comparisons[metric]
  const labels = byStore
    ? ["HLSBRASIL"]
    : live
      ? mock.today.map((_, i) => String(i).padStart(2, "0") + ":00")
      : Array.from({ length: count }, (_, i) => shift(start, i).slice(5))
  const series = (n: number, base: number[]) =>
    byStore
      ? [n]
      : splitCounts(
          n,
          labels.map((_, i) => base[i % base.length]),
          amount(metric),
        )
  const lines = [
    {
      name: live ? "当日" : start + " ~ " + end,
      color: "#3175ff",
      points:
        slug === "overview" && metric === 5
          ? labels.map(() => total)
          : series(total, live ? mock.today : mock.period),
    },
    {
      name: live ? "昨日" : shift(start, -count) + " ~ " + shift(start, -1),
      color: live ? "#14ac87" : "#ff963b",
      points: series(prev[live ? 1 : 0], live ? mock.yesterday : mock.previous),
      dash: !live,
    },
    ...(live ? [{ name: "上周同期", color: "#f05d65", points: series(prev[2], mock.week), dash: true }] : []),
  ]
  const daily = values.map((v, j) =>
    slug === "overview" && j === 5
      ? labels.map(() => v)
      : splitCounts(
          v,
          labels.map((_, i) => mock.period[i % mock.period.length]),
          amount(j),
        ),
  )
  return (
    <main className="biReport">
      <div className="biHeading">
        <h1>{titles[path] || "经营总览"}</h1>
        <Help text="单店经营数据 · 本地模拟，金额以 BRL 计" />
        <div className="biStretch" />
        <Clock />
        <button
          className="biBtn"
          aria-pressed={fixed}
          onClick={() => pin(fixed ? pinned.filter((t) => t !== path) : [...pinned, path])}
        >
          <Pin size={13} />
          {fixed ? "取消固定" : "固定"}
        </button>
      </div>
      {!live && (
        <div className="biDates">
          <label>统计日期</label>
          <select
            aria-label="统计周期"
            value={range}
            onChange={(e) => {
              const n = Number(e.target.value)
              period(n)
              if (n) {
                from(dateAt(1 - n))
                to(dateAt())
              }
            }}
          >
            <option value={7}>近 7 天</option>
            <option value={14}>近 14 天</option>
            <option value={30}>近 30 天</option>
            <option value={0}>自定义</option>
          </select>
          <input
            aria-label="开始日期"
            type="date"
            value={start}
            max={end}
            onChange={(e) => {
              period(0)
              from(e.target.value)
            }}
          />
          至
          <input
            aria-label="结束日期"
            type="date"
            value={end}
            min={start}
            max={dateAt()}
            onChange={(e) => {
              period(0)
              to(e.target.value)
            }}
          />
          <span className="biHint">
            <Info size={14} />
            {!valid ? "请选择 1 至 366 天的有效日期范围" : "按巴西时间统计，今日数据尚未结算，可能存在延迟。"}
          </span>
        </div>
      )}
      {valid && (
        <>
          <section className="biKpis">
            <button aria-label="上一组指标" onClick={() => rotate((offset + 5) % 6)}>
              <ChevronLeft size={16} />
            </button>
            {names.map((_, j) => {
              const i = (offset + j) % 6
              return (
                <button className="biKpi" key={i} aria-pressed={metric === i} onClick={() => choose(i)}>
                  <span>
                    {names[i]}
                    <CircleHelp size={12} aria-label="点击查看趋势" />
                  </span>
                  <strong style={{ fontSize: values[i] >= 10000000 ? 17 : undefined }}>
                    {fmt(values[i], amount(i))}
                  </strong>
                  {comparisons[i].map((p, k) => {
                    const diff = values[i] - p
                    return (
                      <small
                        key={k}
                        title={"对比值 " + fmt(p, amount(i)) + " · 差值 " + fmt(diff, amount(i))}
                      >
                        <span>{live ? changes[k] : "环比上一周期"}</span>
                        <b className={diff >= 0 ? "biRise" : "biFall"}>
                          {diff >= 0 ? "↑" : "↓"}
                          {Math.abs((diff / p) * 100).toFixed(1)}%
                        </b>
                        <i>
                          {diff >= 0 ? "+" : ""}
                          {Math.abs(diff) >= 1000 ? (diff / 1000).toFixed(1) + "k" : fmt(diff, amount(i))}
                        </i>
                      </small>
                    )
                  })}
                </button>
              )
            })}
            <button aria-label="下一组指标" onClick={() => rotate((offset + 1) % 6)}>
              <ChevronRight size={16} />
            </button>
          </section>
          <section className="biBox biTrend">
            <div className="biTrendHead">
              {live ? (
                <>
                  <Help text="切换小时走势与店铺汇总" />
                  <div className="biSwitch">
                    {["按时段", "按店铺"].map((s, i) => (
                      <button key={s} aria-pressed={Boolean(i) === byStore} onClick={() => store(Boolean(i))}>
                        {s}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <h2>
                  <Help text="对比紧邻的前一等长周期" />
                  {names[metric]}趋势
                </h2>
              )}
              {live && <span>{names[metric]}</span>}
            </div>
            <CardPin section="趋势图" />
            <Chart lines={lines} labels={labels} amount={amount(metric)} />
          </section>
          {trading ? (
            <Details rows={rows} history={history} start={start} days={count} />
          ) : (
            <section className="biBox">
              <div className="biSection">
                <h2>
                  <Help text="单店每日数据" />
                  {titles[path]}明细
                </h2>
                <input
                  type="search"
                  placeholder="筛选日期"
                  value={search}
                  onChange={(e) => query(e.target.value)}
                />
                <CardPin section="明细表" />
              </div>
              <table className="biTable">
                <thead>
                  <tr>
                    <th>日期</th>
                    <th>店铺</th>
                    {names.map((n) => (
                      <th key={n}>{n}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {labels.map(
                    (_, i) =>
                      shift(start, i).includes(search) && (
                        <tr key={i}>
                          <td>{shift(start, i)}</td>
                          <td>HLSBRASIL</td>
                          {values.map((_, j) => (
                            <td key={j}>{fmt(daily[j][i], amount(j))}</td>
                          ))}
                        </tr>
                      ),
                  )}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </main>
  )
}
