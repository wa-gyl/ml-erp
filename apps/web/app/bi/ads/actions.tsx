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
  if (["调竞价", "改预算", "改售价"].includes(action)) return "R$ " + money(+value)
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
  const cash = ["调竞价", "改预算", "改售价"].includes(action)
  const initial =
    action === "调竞价"
      ? (Math.max(1, Math.round(c.bid * 0.9)) / 100).toFixed(2)
      : action === "改预算"
        ? (c.budget / 100).toFixed(2)
        : action === "改售价"
          ? (c.price / 100).toFixed(2)
          : action === "改标题"
            ? c.name
            : action === "否词"
              ? c.term
              : action === "改主图"
                ? String(c.photo)
                : ""
  const value = input ?? initial
  const encoded = cash ? String(Math.round(+value * 100)) : value.trim()
  const valid = cash
    ? Number(encoded) > 0 &&
      Number(encoded) < 1e10 &&
      /^\d+(\.\d{1,2})?$/.test(value) &&
      +encoded !== (action === "改售价" ? c.price : action === "调竞价" ? c.bid : c.budget)
    : action === "补货"
      ? /^[1-9]\d{0,5}$/.test(value)
      : action === "改标题" || action === "改主图"
        ? !!encoded && encoded !== initial
        : true
  const spend = api ? 0 : s.spend * (+encoded / c.bid)
  const impact =
    api ? (issue?.estimatedImpact ?? unavailable) : !days.length ? unavailable : action === "调竞价"
      ? "假设点击和销售额不变、CPC 与竞价同比例变化，ACOS " +
        pct(s.acos) +
        " → " +
        (s.sales ? pct(spend / s.sales) : unavailable) +
        "，日均花费" +
        (spend < s.spend ? "减少" : "增加") +
        " R$ " +
        money(Math.abs(s.spend - spend) / days.length)
      : action === "改预算"
        ? "每日预算上限 R$ " + money(c.budget) + " → " + describe(action, encoded)
        : action === "改售价"
          ? "假设销量和花费不变，ACOS " +
            pct(s.acos) +
            " → " +
            (s.units && Number(encoded) > 0 ? pct(s.spend / (s.units * +encoded)) : unavailable)
          : action === "补货"
            ? "登记待入仓 " + encoded + " 件，不改变当前可售库存"
            : action === "暂停"
              ? "暂停投放，所选时段日均花费 R$ " + money(s.spend / days.length)
              : action === "否词"
                ? "屏蔽该搜索词，所选时段关联花费 R$ " + money(s.spend)
                : "将更新本地配置，销售影响：" + unavailable
  const entries = actions.filter((a) => a !== (c.paused ? "暂停" : "恢复"))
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
          : action === "否词"
            ? "未屏蔽"
            : action === "补货"
              ? c.restock + " 件"
              : cash
                ? "R$ " + initial
                : describe(action, initial)
    const after =
      action === "暂停"
        ? "暂停"
        : action === "恢复"
          ? "在投"
          : action === "否词"
            ? "已屏蔽 " + encoded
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
              花费 R$ {money(s.spend)}　·　{s.orders} 单　·　ACOS {pct(s.acos)}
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
          {issue?.reasonCode === "ACOS_OVER_TARGET" && (
            <button className="btn6" aria-pressed={action === "暂停"} onClick={() => select("暂停")}>
              暂停
            </button>
          )}
        </div>
        {!c.paused && (
          <details>
            <summary>其他操作</summary>{" "}
            <div className="row6">
              {entries
                .filter(
                  (a) => a !== suggestion && !(issue?.reasonCode === "ACOS_OVER_TARGET" && a === "暂停"),
                )
                .map((a) => (
                  <button
                    key={a}
                    className="btn6"
                    disabled={a === "否词" && c.negative}
                    aria-pressed={a === action}
                    onClick={() => select(a)}
                  >
                    {a}
                  </button>
                ))}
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
                    readOnly={action === "否词"}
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
            {c.paused ? "暂停" : "在投"}　日预算 R$ {money(c.budget)}　竞价 R$ {money(c.bid)}
          </p>
          <p>
            售价 R$ {money(c.price)} · ★ {c.rating}　库存 {stock.available} · 待入仓 {c.restock}
          </p>
          <p>
            关键词 {c.keyword} / 搜索词 {c.term} {c.negative && "已否词"}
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
