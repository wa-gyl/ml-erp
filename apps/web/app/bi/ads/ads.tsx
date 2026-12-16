"use client"
import { useOperations } from "@/components/local-operations"
import { useState } from "react"
import { ChartNoAxesCombined, Clock3 } from "lucide-react"
import { Spark } from "@/components/bi/chart"
import { useLocal } from "@/lib/local"
import {
  Change,
  Daily,
  reports,
  stats,
  display,
  keys,
  labels,
  dimensions,
  analyzeAds,
  money,
  pct,
  unavailable,
} from "@/lib/ads"
import { defaultRules, stockHealth } from "@/lib/stock-health"
import { brt } from "@/lib/demo"
import { day, dateAt } from "@/lib/bi"
import { RuleNote } from "@/components/rule-note"
import { byPriority, Insight } from "@/lib/insights/rules"
import { Stages } from "./stages"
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
const main = ["spend", "sales", "roas", "usage"] as const
const shift = (date: string, n: number) => new Date(Date.parse(date) + n * day).toISOString().slice(0, 10)
export default function Ads({ risk }: { risk: boolean }) {
  const [stored, save] = useLocal<Change[]>("v6.ads", [])
  const api = useOperations()
  const [notice, notify] = useState("")
  const log = api?.history ?? stored.map((x) => ({
    ...x,
    action: (String(x.action) === "改价"
      ? "改售价"
      : String(x.action) === "开启"
        ? "恢复"
        : x.action) as Change["action"],
  }))
  const [rules] = useLocal("p2.rules", defaultRules)
  const [dim, group] = useState(0),
    [selected, select] = useState("")
  const today = api?.asOf ?? dateAt()
  const [period, setPeriod] = useState({ length: 30, end: today, preset: 30 })
  const { length, end, preset } = api?.period ?? period
  const range = api?.range ?? setPeriod
  const [custom, setCustom] = useState(false)
  const start = shift(end, 1 - length)
  const rows = api ? api.rows.filter(r => r.date >= start) : reports(length, end)
  const previous = api ? api.rows.filter(r => r.date < start) : reports(length, shift(start, -1))
  const now = api?.report.current ?? stats(rows), prev = api?.report.previous ?? stats(previous)
  const groupByDay = new Map<string, Daily[]>()
  for (const row of api ? [] : rows) {
    if (!groupByDay.has(row.date)) groupByDay.set(row.date, [])
    groupByDay.get(row.date)!.push(row)
  }
  const daily = api?.report.daily ?? Array.from(groupByDay, ([date, slice]) => ({date, ...stats(slice)}))
  const objects = api ? api.configs.map(c => {
    const days = api.rows.filter(r => r.date >= start && r.dbId === c.dbId)
    const s = c.metrics
    const findings = api.findings.filter(f => f.objectType === "活动" && f.object === c.campaign) as Insight<Change["action"]>[]
    const issue = findings.find(f => f.severity !== "info")
    const highCost = issue?.reasonCode === "SPEND_NO_ORDER" || issue?.reasonCode === "ROAS_BELOW_TARGET"
    const priority = issue?.priority ?? 0
    const available = c.available
    const suggestion: Change["action"] = c.paused ? "恢复" : issue?.suggestedAction[0].action ?? "调整目标 ROAS"
    return {item:{...c, history:api.history.filter(h => h.dbId === c.dbId)}, days, s, stock:{available},
      findings, issue, highCost, priority, projected:highCost ? priority : 0, spend:s.spend, sales:s.sales, suggestion}
  }).sort(byPriority) : analyzeAds(rows, stockHealth(rules), log)
  const issues = objects.filter((o) => (risk && !api ? o.highCost : o.issue))
  const picked = objects.find((o) => o.item.campaign === selected)
  function metric(k: keyof typeof now) {
    const v = now[k],
      p = prev[k]
    const complete = api?.report.complete ?? true
    const diff = api ? api.report.diff[k] : p && v !== null ? (v - p) / p : null
    return (
      <div key={k} title={"上期 " + (complete ? display(prev, k) : unavailable)}>
        <small>{labels[k]}</small>
        <b>{display(now, k)}</b>
        <small>较上期 {diff === null ? unavailable : (diff > 0 ? "+" : "") + pct(diff)}</small>
      </div>
    )
  }
  const button = (o: (typeof objects)[number]) => (
    <button className="btn6" onClick={() => select(o.item.campaign)}>
      {o.item.paused ? "复盘/恢复" : (o.issue?.suggestedAction[0].button ?? "查看详情")}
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
            if (from > to || (api && (Date.parse(to) - Date.parse(from)) / day >= 366)) {
              e.currentTarget.querySelectorAll("input")[1].setCustomValidity(from > to ? "结束日期不能早于开始日期" : "每次最多查询 366 天")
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
      {notice && <a className="notice6" href="/approvals">{notice} · 前往审批中心 →</a>}
      {api && daily.length < length && <p className="cap6">所选周期有缺失，仅汇总已入库的 {daily.length} 天。</p>}
      <section className="box6">
        <RuleNote text={api ? api.adConclusion : "整体 ROAS " + display(now, "roas") + " · 稳定盈利期 " + issues.length + " 条在投活动需处理。切换本地 API 查看冷启动止损与阶段进度。"} items={issues.flatMap((o) => o.findings)} />{" "}
        {rows.length > 0 && <div className="adStats">{main.map(metric)}</div>}
        <details>
          <summary>更多指标</summary>
          <div className="adStats">{keys.filter((k) => !main.some((m) => m === k)).map(metric)}</div>
        </details>
      </section>
      <section className="box6">
        <h2 className="cap6">
          需要你处理 <span className="pill6">规则</span>
          <small>{api ? "稳定盈利看完整日，冷启动看阶段累计" : "按超目标花费排序"}</small>
        </h2>
        {issues.slice(0, 5).map((o) => (
          <div className="issueAd" key={o.item.campaign}>
            <button onClick={() => select(o.item.campaign)}>{o.item.campaign}</button>
            <span className="orange6">{(o.item.strategy) + " · "}{o.issue?.message}</span>
            <span className="dim6">{api && o.issue && !o.highCost
              ? o.issue.evidence[0].field + " " + o.issue.evidence[0].value
              : "花费 R$ " + money(Number(o.issue?.evidence.find(e => e.field === "花费")?.value ?? o.s.spend))}</span>
            {button(o)}
          </div>
        ))}
        {!issues.length && <p className="cap6">{rows.length ? "今天没有需要处理的" : "所选周期暂无数据"}</p>}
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
                {["对象", "花费", "订单", "ROAS / 目标", "花费趋势", "建议动作"].map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            {[false, true].map((paused) => (
              <tbody key={String(paused)}>
                <tr>
                  <th colSpan={6}>{paused ? "已暂停" : "在投"}</th>
                </tr>
                {objects
                  .filter((o) => o.item.paused === paused)
                  .map((o) => {
                    const c = o.item
                    return (
                      <tr key={c.campaign} onClick={() => select(c.campaign)}>
                        <td>{[c.campaign, c.group, c.sku, c.term][dim]} <small>{c.strategy}</small></td>
                        <td>{money(o.s.spend)}</td>
                        <td>{o.s.orders}</td>
                        <td>{display(o.s,"roas")} / {c.productAds.target ?? "未设置"}</td>
                        <td>
                          {o.days.length < 2 ? (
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
            ))}
          </table>
        </details>
      </section>
      <section className="box6">
        <div className="row6 cap6"><h2>Product Ads · 投放建议</h2><small>不计入待办 · 已结束的完整日</small></div>
        {objects.filter(o => !o.item.paused && o.item.strategy === "稳定盈利").map(({item:c,s}) =>
          <button key={c.campaign} className="roasLine" onClick={() => select(c.campaign)}>
            <b>{c.campaign}</b><span>ROAS objetivo　{c.productAds.target ?? "未设置"}</span>
            <span>预算使用率　{pct(api ? c.productAds.closedUsage ?? null : s.usage)}</span>
            <span>{c.productAds.target ? c.productAds.tips.join(" · ") || c.productAds.observation : "未设置目标，不判断达标"}</span>
          </button>)}
        <details><summary>目标、拍卖与共享预算说明</summary>
          <div className="cap6 roasHelp">
            <p>ROAS = 广告销售额 ÷ 广告投入。ROAS objetivo 是每投入 R$1 期望的销售额。ACOS 仅作辅助。</p>
            <p>拍卖参考 ≈ 目标 ROAS × 相关性（链接质量和销售历史）。目标太高会减少竞拍灵活性，可能抢不到曝光。零成交先靠自然单或低价活动积累。</p>
            <p>保本 ROAS = 售价 ÷（后台单件净收款 − 货盘成本）。结合毛利率，目标可在保本值上加 0.3–0.5，不固定设 5 倍。</p>
            <p>日均预算允许结转。调整后等 3–4 天初看，约 7 天再评估。共享预算按表现重新分配，合计不增加，创建不足 7 天不参与。</p>
            <p>Aumentar Vendas 一键活动启用后不自动增减商品。大促临时增额和共享预算仅作说明，未连接平台。</p>
          </div>
        </details>
      </section>
      <Stages notify={notify}/>
      <section className="box6">
        <details>
          <summary>看逐日明细</summary>
          {daily.length > 0 && <Trend points={daily} />}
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
                        <button className="link6" onClick={() => select(objects.find(o => o.item.sku === a.sku)?.item.campaign ?? "")}>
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
        <ActionPanel
          key={String(picked.item.paused)}
          {...picked}
          close={() => select("")}
          commit={async (entry) => {
            if (!api) { save([entry, ...log]); return "" }
            const key = api.configs.find(c => c.campaign === picked.item.campaign)!.dbId
            const error = await api.submit("campaign", key, entry.action, entry.value)
            if (!error) {
              select("")
              notify(picked.item.campaign + " · " + entry.action + " 已提交，批准后生效")
            }
            return error
          }}
        />
      )}
    </main>
  )
}
