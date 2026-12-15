"use client"
import { useState } from "react"
import { ChartNoAxesCombined, Clock3 } from "lucide-react"
import { Spark } from "@/components/bi/chart"
import { useLocal } from "@/lib/local"
import {
  Change,
  configs,
  applied,
  reports,
  stats,
  display,
  keys,
  labels,
  dimensions,
  highCost,
  money,
  pct,
  target,
  unavailable,
} from "@/lib/ads"
import { defaultRules, stockHealth } from "@/lib/stock-health"
import { brt } from "@/lib/demo"
import { day, dateAt } from "@/lib/bi"
import ActionPanel from "./actions"
import "./ads.css"

function Trend({ points }: { points: (ReturnType<typeof stats> & { date: string })[] }) {
  const days = points.map((p) => p.date)

  const max = Math.max(...points.map((p) => Math.max(p.sales, p.spend)), 1)
  const maxRate = Math.max(...points.map((p) => p.acos || 0), 0.01)
  const x = (i: number) => 55 + ((i + 0.5) * 935) / days.length
  const width = Math.min(19, 370 / days.length)
  return (
    <div className="box6">
      <div className="row6 cap6">
        <ChartNoAxesCombined size={16} />
        <h2>逐日趋势</h2>
        <small>左轴 BRL · 右轴 ACOS</small>
        <div className="row6 push6 adLegend">
          <i />
          广告花费
          <i />
          广告销售额
          <i />
          ACOS
        </div>
      </div>
      <svg className="adChart" viewBox="0 0 1050 166" aria-label="广告花费、广告销售额与 ACOS 逐日趋势">
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <path d={`M55 ${136 - t * 114}H990`} stroke="#e5eaf3" strokeDasharray="4 3" />
            <text x={48} textAnchor="end" y={140 - t * 114}>
              {money(max * t)}
            </text>
            <text x={998} y={140 - t * 114}>
              {pct(maxRate * t)}
            </text>
          </g>
        ))}
        {points.map((s, i) => (
          <g key={i}>
            <title>
              {days[i] +
                " · 花费 " +
                money(s.spend) +
                " · 销售额 " +
                money(s.sales) +
                " · ACOS " +
                pct(s.acos)}
            </title>
            {[s.spend, s.sales].map((v, j) => (
              <rect
                key={j}
                x={x(i) - width * 1.1 + j * width * 1.2}
                y={136 - (v / max) * 114}
                width={width}
                height={(v / max) * 114}
                rx="2"
                fill={j ? "#9bc7ff" : "#306eff"}
              />
            ))}
            <text x={x(i)} y={156} textAnchor="middle">
              {i % Math.ceil(days.length / 10) === 0 ? days[i].slice(5) : ""}
            </text>
          </g>
        ))}
        <polyline
          points={points.map((s, i) => x(i) + "," + (136 - ((s.acos || 0) / maxRate) * 114)).join(" ")}
          fill="none"
          stroke="#e08a20"
          strokeWidth="2"
        />
        {points.map((s, i) => (
          <circle
            key={i}
            cx={x(i)}
            cy={136 - ((s.acos || 0) / maxRate) * 114}
            r={Math.min(4, width / 2)}
            fill="white"
            stroke="#e08a20"
            strokeWidth="2"
          >
            <title>{pct(s.acos)}</title>
          </circle>
        ))}
      </svg>
    </div>
  )
}
const main = ["spend", "sales", "acos", "roas"] as const
const shift = (date: string, n: number) => new Date(Date.parse(date) + n * day).toISOString().slice(0, 10)
export default function Ads({ risk }: { risk: boolean }) {
  const [log, save] = useLocal<Change[]>("v6.ads", [])
  const [rules] = useLocal("p2.rules", defaultRules)
  const [dim, group] = useState(0),
    [selected, select] = useState("")
  const today = dateAt()
  const [{ length, end, preset }, range] = useState({ length: 30, end: today, preset: 30 })
  const [custom, setCustom] = useState(false)
  const start = shift(end, 1 - length)
  const rows = reports(length, end)
  const now = stats(rows),
    prev = stats(reports(length, shift(start, -1)))
  const daily = Array.from({ length }, (_, i) => {
    const slice = rows.slice(i * configs.length, (i + 1) * configs.length)
    return { date: slice[0].date, ...stats(slice) }
  })
  const health = stockHealth(rules)
  const objects = configs
    .map((c) => {
      const item = applied(c, log),
        days = rows.filter((r) => r.sku === c.sku),
        s = stats(days),
        stock = health.find((x) => x.sku === c.sku)!
      const excess = Math.max(0, s.spend - (s.sales * target) / 100)
      const suggestion: Change["action"] = item.paused
        ? "改价"
        : !s.orders
          ? "暂停"
          : !stock.available
            ? "补货"
            : "调竞价"
      return { item, days, s, stock, suggestion, excess }
    })
    .sort((a, b) => b.excess - a.excess)
  const issues = objects.filter((o) => highCost(o.s))
  const extra = (issues.reduce((n, o) => n + (o.item.paused ? 0 : o.excess), 0) * 30) / length
  const picked = objects.find((o) => o.item.sku === selected)
  function metric(k: keyof typeof now) {
    const v = now[k],
      p = prev[k]
    const diff = p && v !== null ? (v - p) / p : null
    return (
      <div key={k} title={"上期 " + display(prev, k)}>
        <small>{labels[k]}</small>
        <b>{display(now, k)}</b>
        <small>较上期 {diff === null ? unavailable : (diff > 0 ? "+" : "") + pct(diff)}</small>
      </div>
    )
  }
  const button = (o: (typeof objects)[number]) => (
    <button className="btn6" onClick={() => select(o.item.sku)}>
      {!highCost(o.s) ? "查看详情" : o.suggestion === "调竞价" ? "降竞价" : o.suggestion}
    </button>
  )
  return (
    <main className="desk adDesk">
      <div className="title6">
        <h1>广告流量</h1>
        <small>
          {start} 至 {end}　对比 {shift(start, -length)} 至 {shift(start, -1)}
        </small>
        <div className="row6 push6">
          {[7, 14, 30].map((n) => (
            <button
              key={n}
              className="btn6"
              aria-pressed={preset === n && !custom}
              onClick={() => {
                range({ length: n, end: today, preset: n })
                setCustom(false)
              }}
            >
              近{n}天
            </button>
          ))}
          <button className="btn6" aria-pressed={custom || !preset} onClick={() => setCustom(!custom)}>
            自定义
          </button>
        </div>
      </div>
      {custom && (
        <form
          className="row6 cap6"
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget),
              from = String(data.get("from")),
              to = String(data.get("to"))
            if (from > to) {
              e.currentTarget.querySelectorAll("input")[1].setCustomValidity("结束日期不能早于开始日期")
              e.currentTarget.reportValidity()
              return
            }
            range({ length: (Date.parse(to) - Date.parse(from)) / day + 1, end: to, preset: 0 })
            setCustom(false)
          }}
          onChange={(e) => e.currentTarget.querySelectorAll("input")[1].setCustomValidity("")}
        >
          <input required type="date" name="from" aria-label="开始日期" max={today} defaultValue={start} />至
          <input required type="date" name="to" aria-label="结束日期" max={today} defaultValue={end} />
          <button className="btn6 blue6">应用</button>
        </form>
      )}
      <section className="box6">
        <div className="verdict">
          {preset ? "近" + length + "天" : "所选时段"}整体 ACOS{" "}
          {now.acos === null ? unavailable : now.acos > target / 100 ? "高于" : "未超过"}目标 {target}%
          {issues.length ? (
            <>
              ，优先检查 <b>{issues.length} 条广告</b>。按当前日均表现，预计每 30 天超目标花费{" "}
              <strong>R$ {money(extra)}</strong>。
            </>
          ) : (
            "，没有需要处理的广告。"
          )}
          <small>仅估算仍在投的异常广告，按各自超出目标的花费计算。</small>
        </div>
        <div className="adStats">{main.map(metric)}</div>
        <details>
          <summary>更多指标</summary>
          <div className="adStats">{keys.filter((k) => !main.some((m) => m === k)).map(metric)}</div>
        </details>
      </section>
      <section className="box6">
        <h2 className="cap6">
          需要你处理 <small>{risk ? "高花费低产出 · " : ""}按超目标花费排序</small>
        </h2>
        {issues.slice(0, 5).map((o) => (
          <div className="issueAd" key={o.item.sku}>
            <button onClick={() => select(o.item.sku)}>{o.item.campaign}</button>
            <span className="orange6">{o.s.orders ? "ACOS " + pct(o.s.acos) + " 超目标" : "花了钱没单"}</span>
            <span className="dim6">
              花费 R$ {money(o.s.spend)}
              {o.item.paused ? " · 已暂停" : ""}
            </span>
            {button(o)}
          </div>
        ))}
        {!issues.length && <p className="cap6">今天没有需要处理的</p>}
        <details>
          <summary>查看全部优化对象</summary>
          <div className="row6 cap6">
            {dimensions.map((d, i) => (
              <button key={d} className="btn6" aria-pressed={dim === i} onClick={() => group(i)}>
                {d}
              </button>
            ))}
          </div>
          <table className="nums6 adObjects">
            <thead>
              <tr>
                {["对象", "花费", "订单", "ACOS", "花费趋势", "建议动作"].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {objects.map((o) => {
                const c = o.item
                return (
                  <tr key={c.sku} onClick={() => select(c.sku)}>
                    <td>{[c.campaign, c.group, c.sku, c.term][dim]}</td>
                    <td>{money(o.s.spend)}</td>
                    <td>{o.s.orders}</td>
                    <td>{pct(o.s.acos)}</td>
                    <td>
                      {length === 1 ? (
                        <small>单日无趋势</small>
                      ) : (
                        <Spark points={o.days.map((d) => d.spend)} />
                      )}
                    </td>
                    <td>{button(o)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </details>
      </section>
      <section className="box6">
        <details>
          <summary>看逐日明细</summary>
          <Trend points={daily} />
          <table className="nums6 adDaily">
            <thead>
              <tr>
                {["日期", "花费", "广告销售额", "订单", "ACOS"].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {daily.map((d) => (
                <tr key={d.date}>
                  <td>{d.date}</td>
                  <td>{money(d.spend)}</td>
                  <td>{money(d.sales)}</td>
                  <td>{d.orders}</td>
                  <td>{pct(d.acos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        <details>
          <summary>动作记录与复盘任务</summary>
          {!log.length ? (
            <p className="cap6 dim6">确认操作后自动安排 24 和 48 小时复盘。</p>
          ) : (
            <table className="reviews">
              <thead>
                <tr>
                  <th>改了什么</th>
                  <th>改前 → 改后</th>
                  <th>复看时间 · 巴西时间</th>
                </tr>
              </thead>
              <tbody>
                {log.flatMap((a) =>
                  [24, 48].map((h) => (
                    <tr key={a.time + "-" + h}>
                      <td>
                        <button className="link6" onClick={() => select(a.sku)}>
                          {a.sku} · {a.action}
                        </button>
                      </td>
                      <td>
                        {a.before || unavailable} → {a.after || unavailable}
                      </td>
                      <td>
                        <Clock3 className="inline" size={13} /> {brt(a.time + h * 3600000)} · {h} 小时
                      </td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          )}
        </details>
      </section>
      {picked && (
        <ActionPanel {...picked} close={() => select("")} commit={(entry) => save([entry, ...log])} />
      )}
    </main>
  )
}
