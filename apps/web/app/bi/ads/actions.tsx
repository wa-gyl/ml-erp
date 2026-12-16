import { useOperations } from "@/components/local-operations"
import type { Insight } from "@/lib/insights/rules"
import Image from "next/image"
import { useState } from "react"
import { Drawer } from "@/components/panel"
import {
  actions,
  keys,
  labels,
  display,
  Change,
  Daily,
  Metrics,
  applied,
  money,
  pct,
  unavailable,
} from "@/lib/ads"
import { brt, hint } from "@/lib/demo"
import { readMock } from "@/lib/adapter"

type Action = Change["action"]
function describe(action: Action, value: string) {
  if (["改预算", "改售价"].includes(action)) return "R$ " + money(+value)
  if (action === "补货") return value + " 件"
  if (action === "改主图") return "商品图 " + value
  return value
}
export default function ActionPanel({
  item: c,
  findings,
  issue,
  suggestion,
  s,
  days,
  stock,
  close,
  commit,
}: {
  findings: Insight[]
  issue?: Insight
  suggestion: Action
  item: ReturnType<typeof applied>
  s: Metrics
  days: Daily[]
  stock: { available: number }
  close: () => void
  commit: (entry: Change) => Promise<string>
}) {
  const api = useOperations()
  const [action, pick] = useState<Action>(suggestion)
  const [input, edit] = useState<string>(),
    [confirm, ask] = useState(false),
    [notice, note] = useState("")
  const cash = ["改预算", "改售价"].includes(action)
  const initial =
    action === "调整目标 ROAS"
      ? c.productAds.target ?? ""
      : action === "改预算"
        ? (c.budget / 100).toFixed(2)
        : action === "改售价"
          ? (c.price / 100).toFixed(2)
          : action === "改标题"
            ? c.name
              : action === "改主图"
                ? String(c.photo)
                : ""
  const value = input ?? initial
  const encoded = cash ? String(Math.round(+value * 100)) : value.trim()
  const valid = action === "调整目标 ROAS"
    ? /^[0-9]{1,10}(?:[.][0-9]{1,2})?$/.test(value) && +value > 0 && +value !== +initial
    : cash
    ? Number(encoded) > 0 &&
      Number(encoded) < 1e10 &&
      /^\d+(\.\d{1,2})?$/.test(value) &&
      +encoded !== (action === "改售价" ? c.price : c.budget)
    : action === "补货"
      ? /^[1-9]\d{0,5}$/.test(value)
      : action === "改标题" || action === "改主图"
        ? !!encoded && encoded !== initial
        : true
  const impact = action === "调整目标 ROAS"
    ? "目标过高可能减少曝光。修改后等 3–4 天再看，约 7 天评估。"
    : action === "改预算"
      ? "日均预算可结转。修改后等 3–4 天再看，约 7 天评估。"
      : action === "补货" ? "只登记待入仓量" : "仅更新本地记录"
  const entries = actions.filter(a => a !== (c.paused ? "暂停" : "恢复"))
  const diagnostics = api?.configs.find(x => x.campaign === c.campaign)?.productAds
  const unit = diagnostics?.economics
  function select(a: Action) {
    pick(a)
    edit(undefined)
    ask(false)
    note("")
  }
  async function execute() {
    const before =
      action === "暂停"
        ? "在投"
        : action === "恢复"
          ? "暂停"
            : action === "补货"
              ? c.restock + " 件"
              : cash
                ? "R$ " + initial
                : describe(action, initial) || "未设置"
    const after =
      action === "暂停"
        ? "暂停"
        : action === "恢复"
          ? "在投"
            : action === "补货"
              ? c.restock + Number(encoded) + " 件"
              : describe(action, encoded)
    const error = await commit({ sku: c.sku, action, value: encoded, time: Date.now(), before, after })
    if (api) { note(error); ask(false); return }
    select(suggestion)
    note("已模拟执行" + action + "，已生成 24 / 48 小时复盘任务")
  }
  return (
    <Drawer title="广告优化 · 操作与复盘" close={close}>
      <div className="sheetBody">
        <div className="row6">
          {c.photo != null && <Image width={50} height={50} src={"/products/" + c.photo + ".jpg"} alt={c.name} />}
          <div>
            <b>{c.name}</b>
            <small>
              {c.sku} · {c.campaign} / {c.group}
            </small>
          </div>
        </div>
        <div className="notice6">
          ROAS objetivo　<b>{c.productAds.target ?? "未设置"}</b>　报表 ROAS {display(s,"roas")}　预算使用率 {pct(s.usage)}
          {!!c.productAds.closedDays && <small>诊断范围 · 最近 {c.productAds.closedDays} 个完整日　ROAS {c.productAds.closedRoas?.toFixed(2) ?? unavailable}　预算使用率 {pct(c.productAds.closedUsage ?? null)}</small>}
          <small>{c.productAds.observation} · 日均预算 R$ {money(c.budget)}，余额可结转</small>
          {diagnostics && <small>{diagnostics.sharedEligible ? "已满 7 天，满足共享预算年龄条件" : "未确认已满 7 天，不参与共享预算"}</small>}
          {unit ? <small>单件净利 R$ {unit.profit} · 毛利率 {unit.margin} · {unit.breakEven
            ? "保本 ROAS " + unit.breakEven + " · 参考 " + unit.lower + "–" + unit.upper
            : "净利非正，无法保本"}</small> : <small>保本 ROAS 数据未接入 · 需售价、后台单件净收款和货盘成本</small>}
          {c.productAds.tips.map(tip => <p key={tip}>建议 · {tip}</p>)}
        </div>
        <div>
          {issue ? (
            issue.evidence
              .map(
                (e) =>
                  e.field +
                  " " +
                  (e.field === "花费" ? "R$ " + money(Number(e.value)) : Number(Number(e.value).toFixed(2))) +
                  "（基准 " +
                  (e.field === "花费" ? "R$ " + money(Number(e.benchmark)) : e.benchmark) +
                  "）",
              )
              .join(" · ")
          ) : (
            <>
              花费 R$ {money(s.spend)}　·　{s.orders} 单　·　辅助 ACOS {pct(s.acos)}
            </>
          )}
        </div>
        <div className="row6">
          {issue ? (
            <>
              <span className="pill6">规则</span>
              <b>{issue.message}</b>
              <small>{issue.estimatedImpact}</small>
            </>
          ) : (
            <b>{c.paused ? "已暂停 · 复盘" : "手动操作"}</b>
          )}
          <button className="btn6" aria-pressed={action === suggestion} onClick={() => select(suggestion)}>
            {suggestion}
          </button>
          {issue?.reasonCode === "ROAS_BELOW_TARGET" && (
            <button className="btn6" aria-pressed={action === "暂停"} onClick={() => select("暂停")}>
              暂停
            </button>
          )}
        </div>
        {!c.paused && (
          <details open>
            <summary>活动设置</summary>
            <div className="row6">
              {entries.filter(a => ["改预算", "调整目标 ROAS"].includes(a) && a !== suggestion).map(a =>
                <button key={a} className="btn6" aria-pressed={a === action} onClick={() => select(a)}>{a}</button>
              )}
            </div>
          </details>
        )}
        {!c.paused && (
          <details>
            <summary>本地商品与状态操作</summary>
            <div className="row6">
              {entries.filter(a => !["改预算", "调整目标 ROAS", suggestion].includes(a)
                && !(issue?.reasonCode === "ROAS_BELOW_TARGET" && a === "暂停")).map(a =>
                <button key={a} className="btn6" aria-pressed={a === action} onClick={() => select(a)}>{a}</button>
              )}
            </div>
          </details>
        )}
        {notice && (
          <div role="status" className={api ? "red6" : "green6"}>
            {notice}
          </div>
        )}
        {!confirm && (
          <>
            {action === "改主图" ? (
              <div className="row6">
                {(api ? [0,1,3,6,8,9,13,14] : Array.from(new Set(readMock("products").map((p) => p.photo)))).map((photo) => (
                  <button
                    aria-label={"商品图 " + photo}
                    key={photo}
                    className="btn6"
                    aria-pressed={+value === photo}
                    onClick={() => edit(String(photo))}
                  >
                    <Image width={32} height={32} alt="" src={"/products/" + photo + ".jpg"} />
                  </button>
                ))}
              </div>
            ) : (
              !["暂停", "恢复"].includes(action) && (
                <label>
                  {action}
                  {cash ? " · BRL" : ""}
                  <input
                    key={action}
                    maxLength={80}
                    placeholder={action === "补货" ? "输入件数" : initial}
                    defaultValue={value}
                    onChange={(e) => edit(e.target.value)}
                  />
                </label>
              )
            )}
          </>
        )}
        <div className="notice6">
          <b>
            {confirm ? (api ? "提交审批" : "确认执行") : "预估影响"} · {action} {valid && describe(action, encoded)}
          </b>
          <br />
          {valid ? impact : "请输入有效且不同于原配置的新值"}
        </div>
        <div className="row6">
          <small>{api ? "批准后仅在本地生效" : hint}</small>
          {confirm ? (
            <>
              <button className="btn6 push6" onClick={() => ask(false)}>
                返回修改
              </button>
              <button className="btn6 blue6" onClick={execute}>
                {api ? "提交审批" : "确认执行"}
              </button>
            </>
          ) : (
            <button className="btn6 blue6 push6" disabled={!valid} onClick={() => ask(true)}>
              提交确认
            </button>
          )}
        </div>
        <details>
          <summary>商品与投放数据</summary>
          {findings.slice(issue ? 1 : 0).map((f) => (
            <p key={f.id}>
              规则 · {f.message} · {f.estimatedImpact}
            </p>
          ))}
          <p>
            {c.paused ? "暂停" : "在投"}　日均预算 R$ {money(c.budget)}
          </p>
          <p>
            售价 R$ {money(c.price)} · ★ {c.rating}　库存 {stock.available} · 待入仓 {c.restock}
          </p>
          <p>
            关键词 {c.keyword} / 搜索词 {c.term}
          </p>
          <div className="adStats">
            {keys
              .filter((k) => !["spend", "orders", "acos"].includes(k))
              .map((k) => (
                <div key={k}>
                  <small>{labels[k]}</small>
                  {display(s, k)}
                </div>
              ))}
          </div>
        </details>
        <details>
          <summary>所选时段逐日明细</summary>
          <table className="nums6">
            <thead>
              <tr>
                {["日期", "展现", "点击", "花费", "订单", "销售额", "ACOS"].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((r) => (
                <tr key={r.date}>
                  <td>{r.date.slice(5)}</td>
                  <td>{r.impressions}</td>
                  <td>{r.clicks}</td>
                  <td>{money(r.spend)}</td>
                  <td>{r.orders}</td>
                  <td>{money(r.sales)}</td>
                  <td>{api ? pct((r as Daily & {acos:number|null}).acos) : r.sales ? pct(r.spend / r.sales) : unavailable}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        <details>
          <summary>历史动作</summary>
          {c.history.length ? (
            c.history.map((x) => (
              <div key={x.time}>
                {brt(x.time)}　{x.action}　{describe(x.action, x.value)}
              </div>
            ))
          ) : (
            <small>暂无本地操作</small>
          )}
        </details>
      </div>
    </Drawer>
  )
}
