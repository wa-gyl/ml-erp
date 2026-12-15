"use client"
import { Fragment, useState } from "react"
import {
  ChevronRight,
  ChevronDown,
  CalendarDays,
  ArrowDown,
  ArrowUp,
  ChartNoAxesCombined,
  Clock3,
} from "lucide-react"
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
  Daily,
  unavailable,
} from "@/lib/ads"
import { defaultRules, stockHealth } from "@/lib/stock-health"
import { brt } from "@/lib/demo"
import ActionPanel from "./actions"
import "./ads.css"

const columns = keys.slice(0, 10)
const header = ["展现", "点击", "CTR", "CPC", "花费", "订单", "转化率", "广告销售额", "ACOS", "ROAS"]
function cells(rows: Daily[]) {
  const s = stats(rows)
  return columns.map((k) => <td key={k}>{display(s, k)}</td>)
}
function Trend({ rows }: { rows: Daily[] }) {
  const days = Array.from(new Set(rows.map((r) => r.date)))
  const points = days.map((d) => stats(rows.filter((r) => r.date === d)))
  const max = Math.max(...points.map((p) => Math.max(p.sales, p.spend)), 1)
  const maxRate = Math.max(...points.map((p) => p.acos || 0), 0.01)
  const x = (i: number) => 85 + i * 147
  return (
    <div className="box6">
      <div className="row6 cap6">
        <ChartNoAxesCombined size={16} />
        <h2>七日趋势</h2>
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
      <svg className="adChart" viewBox="0 0 1050 166" aria-label="广告花费、广告销售额与 ACOS 七日趋势">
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
                x={x(i) - 21 + j * 23}
                y={136 - (v / max) * 114}
                width={19}
                height={(v / max) * 114}
                rx="2"
                fill={j ? "#9bc7ff" : "#306eff"}
              />
            ))}
            <text x={x(i)} y={156} textAnchor="middle">
              {days[i].slice(5)}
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
            r={4}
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
export default function Ads({ risk }: { risk: boolean }) {
  const [log, save] = useLocal<Change[]>("v6.ads", [])
  const [rules] = useLocal("p2.rules", defaultRules)
  const [tab, set] = useState(risk ? 1 : 0),
    [dim, group] = useState(0),
    [selected, select] = useState(""),
    [expand, toggle] = useState(""),
    [only, filter] = useState(risk)
  const all = reports(),
    week = all.slice(-7 * configs.length),
    prior = all.slice(0, 7 * configs.length)
  const now = stats(week),
    prev = stats(prior)
  const health = stockHealth(rules)
  const objects = configs.map((c) => {
    const item = applied(c, log),
      days = week.filter((r) => r.sku === c.sku),
      s = stats(days),
      stock = health.find((x) => x.sku === c.sku)!
    const state = !stock.available
      ? "缺货"
      : item.paused
        ? "暂停"
        : stock.low
          ? "低库存"
          : (s.usage ?? 0) >= 0.9
            ? "预算告急"
            : "在投"
    return { item, days, s, stock, state }
  })
  const active = objects.find((x) => x.item.sku === selected)
  const visible = objects.filter((x) => !only || highCost(x.s))
  const period = (r: Daily[]) => r[0].date + " 至 " + r[r.length - 1].date
  return (
    <main className="desk adDesk">
      <div className="title6">
        <h1>广告流量</h1>
        <span className="pill6">近 7 天</span>
        <CalendarDays size={15} />
        {period(week)}
        <small>对比 {period(prior)}</small>
        <span className="push6 dim6">巴西时间 UTC−3 · BRL</span>
      </div>
      <section className="adStats">
        {keys.slice(0, 16).map((k) => {
          const v = now[k],
            p = prev[k],
            change = v !== null && p ? (v - p) / p : null
          return (
            <div key={k} title={"前 7 天 " + display(prev, k)}>
              <small>{labels[k]}</small>
              <b>{display(now, k)}</b>
              <div>
                环比{" "}
                {change === null ? (
                  unavailable
                ) : (
                  <span className={change < 0 ? "red6" : "green6"}>
                    {change < 0 ? <ArrowDown size={11} /> : change > 0 ? <ArrowUp size={11} /> : null}
                    {pct(Math.abs(change))}
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </section>
      {tab === 0 && <Trend rows={week} />}
      <section className="box6">
        <div className="tabs6">
          {["7 日明细", "优化对象", "复盘任务"].map((t, i) => (
            <button key={t} aria-pressed={tab === i} onClick={() => set(i)}>
              {t} · {[week.length, objects.length, log.length * 2][i]}
            </button>
          ))}
          <small className="push6">每日一条活动 × SKU · 金额 BRL</small>
        </div>
        {tab === 0 ? (
          <div className="scroll6">
            <table className="nums6 adDaily">
              <thead>
                <tr>
                  {["日期", "活动 / SKU", ...header, "自然销量", "广告销量", "总销售额", "日预算"].map(
                    (h) => (
                      <th key={h}>{h}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {[...week].reverse().map((r) => {
                  const id = r.date + r.sku,
                    c = configs.find((x) => x.sku === r.sku)!
                  return (
                    <Fragment key={id}>
                      <tr onClick={() => toggle(expand === id ? "" : id)}>
                        <td>
                          <button className="row6 link6" aria-expanded={expand === id}>
                            {expand === id ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            {r.date.slice(5)}
                          </button>
                        </td>
                        <td>
                          {c.campaign}
                          <small>{r.sku}</small>
                        </td>
                        {cells([r])}
                        <td>{r.organic}</td>
                        <td>{r.units}</td>
                        <td>{money(r.total)}</td>
                        <td>{money(r.budget)}</td>
                      </tr>
                      {expand === id && (
                        <tr>
                          <td className="notice6" colSpan={16}>
                            广告组　{c.group}　　 关键词　{c.keyword}　　 搜索词　{c.term}　　 链接访问　
                            {r.visits}　　 成交订单　{r.listingOrders}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : tab === 1 ? (
          <>
            <div className="row6 cap6">
              {dimensions.map((v, i) => (
                <button className="btn6" aria-pressed={dim === i} key={v} onClick={() => group(i)}>
                  {v}
                </button>
              ))}
              <button className="btn6" aria-pressed={only} onClick={() => filter(!only)}>
                高花费低产出 · {objects.filter((o) => highCost(o.s)).length}
              </button>
              <small className="push6">ACOS &gt; {target}% 或有花费无订单 · 右滑查看更多指标 →</small>
            </div>
            <div className="scroll6">
              <table className="nums6 adObjects">
                <thead>
                  <tr>
                    {[
                      dimensions[dim],
                      "状态",
                      "日预算",
                      "竞价",
                      ...header,
                      "预算消耗率",
                      "7 天花费",
                      "库存",
                      "售价",
                      "评分",
                      "链接访问",
                      "链接转化率",
                      "操作",
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map(({ item: c, s, stock, days, state }) => (
                    <tr key={c.sku} onClick={() => select(c.sku)}>
                      <td>
                        <button className="link6">{[c.campaign, c.group, c.sku, c.term][dim]}</button>
                        <small>
                          {dim === 2 ? c.name : c.sku}
                          {c.negative ? " · 已否词" : ""}
                        </small>
                      </td>
                      <td>
                        <span
                          className={
                            "pill6 " +
                            (state === "缺货"
                              ? "red6"
                              : state === "在投"
                                ? "green6"
                                : state === "暂停"
                                  ? ""
                                  : "orange6")
                          }
                        >
                          {state}
                        </span>
                        {c.paused && state !== "暂停" && <small>已暂停</small>}
                      </td>
                      <td>{money(c.budget)}</td>
                      <td>{money(c.bid)}</td>
                      {cells(days)}
                      <td>{pct(s.usage)}</td>
                      <td>
                        <Spark points={days.map((d) => d.spend)} />
                      </td>
                      <td>{stock.available}</td>
                      <td>{money(c.price)}</td>
                      <td>{c.rating}</td>
                      <td>{s.visits}</td>
                      <td>{pct(s.listing)}</td>
                      <td>
                        <button className="link6">优化操作 ›</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="cap6 dim6">
              每个活动对应一个广告组、SKU
              和搜索词。预算消耗率使用各日预算之和；调整仅影响当前配置，不回写历史日报。库存取各仓可用合计。
            </div>
          </>
        ) : (
          <>
            {!log.length ? (
              <div className="empty6">暂无复盘任务。确认优化操作后自动生成 24 和 48 小时任务。</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    {["复盘时间 · BRT", "周期", "活动 / SKU", "动作", "执行前 ACOS", "复盘结果", "状态"].map(
                      (h) => (
                        <th key={h}>{h}</th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {log.flatMap((a) =>
                    [24, 48].map((hours) => {
                      const x = objects.find((o) => o.item.sku === a.sku)!
                      const due = a.time + hours * 3600000
                      return (
                        <tr key={a.time + "-" + hours}>
                          <td>
                            <div className="row6">
                              <Clock3 size={14} />
                              {brt(due)}
                            </div>
                          </td>
                          <td>{hours} 小时</td>
                          <td>
                            <button className="link6" onClick={() => select(a.sku)}>
                              {x.item.campaign}
                            </button>
                            <small>{a.sku}</small>
                          </td>
                          <td>{a.action}</td>
                          <td>{pct(x.s.acos)}</td>
                          <td>{unavailable}</td>
                          <td>
                            <span className="pill6">{Date.now() >= due ? "待复盘" : "待到期"}</span>
                          </td>
                        </tr>
                      )
                    }),
                  )}
                </tbody>
              </table>
            )}
          </>
        )}
      </section>
      {active && (
        <ActionPanel {...active} close={() => select("")} commit={(entry) => save([entry, ...log])} />
      )}
    </main>
  )
}
