import Image from "next/image"
import { useState } from "react"
import { Drawer } from "@/components/panel"
import { actions, Change, Daily, Metrics, applied, money, pct, unavailable } from "@/lib/ads"
import { brt, hint } from "@/lib/demo"
import { readMock } from "@/lib/adapter"

type Action = Change["action"]
function describe(action: Action, value: string) {
  if (["调竞价", "改预算", "改价"].includes(action)) return "R$ " + money(+value)
  if (action === "补货") return value + " 件"
  if (action === "改主图") return "商品图 " + value
  return value
}
export default function ActionPanel({
  item: c,
  s,
  days,
  stock,
  close,
  commit,
}: {
  item: ReturnType<typeof applied>
  s: Metrics
  days: Daily[]
  stock: { available: number }
  close: () => void
  commit: (entry: Change) => void
}) {
  const [action, pick] = useState<Action>("调竞价")
  const [input, edit] = useState<string>(),
    [confirm, ask] = useState(false),
    [notice, note] = useState("")
  const cash = ["调竞价", "改预算", "改价"].includes(action)
  const initial =
    action === "调竞价"
      ? (Math.max(1, Math.round(c.bid * 0.9)) / 100).toFixed(2)
      : action === "改预算"
        ? (c.budget / 100).toFixed(2)
        : action === "改价"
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
      +encoded !== (action === "改价" ? c.price : action === "调竞价" ? c.bid : c.budget)
    : action === "补货"
      ? /^[1-9]\d{0,5}$/.test(value)
      : action === "改标题" || action === "改主图"
        ? !!encoded && encoded !== initial
        : true
  const spend = s.spend * (+encoded / c.bid)
  const impact =
    action === "调竞价"
      ? "假设点击和销售额不变、CPC 与竞价同比例变化，ACOS " +
        pct(s.acos) +
        " → " +
        (s.sales ? pct(spend / s.sales) : unavailable) +
        "，日均花费" +
        (spend < s.spend ? "减少" : "增加") +
        " R$ " +
        money(Math.abs(s.spend - spend) / 7)
      : action === "改预算"
        ? "每日预算上限 R$ " + money(c.budget) + " → " + describe(action, encoded)
        : action === "改价"
          ? "假设销量和花费不变，ACOS " +
            pct(s.acos) +
            " → " +
            (s.units ? pct(s.spend / (s.units * +encoded)) : unavailable)
          : action === "补货"
            ? "登记待入仓 " + encoded + " 件，不改变当前可售库存"
            : action === "暂停"
              ? "暂停投放，近 7 天日均花费 R$ " + money(s.spend / 7)
              : action === "否词"
                ? "屏蔽该搜索词，近 7 天关联花费 R$ " + money(s.spend)
                : "将更新本地配置，销售影响：" + unavailable
  const entries = actions.filter((a) => a !== (c.paused ? "暂停" : "开启"))
  function select(a: Action) {
    pick(a)
    edit(undefined)
    ask(false)
    note("")
  }
  function execute() {
    commit({ sku: c.sku, action, value: encoded, time: Date.now() })
    select("调竞价")
    note("已模拟执行" + action + "，已生成 24 / 48 小时复盘任务")
  }
  return (
    <Drawer title="广告优化 · 操作与复盘" close={close}>
      <div className="sheetBody">
        <div className="row6">
          <Image width={50} height={50} src={"/products/" + c.photo + ".jpg"} alt={c.name} />
          <div>
            <b>{c.name}</b>
            <small>
              {c.sku} · {c.campaign} / {c.group}
            </small>
          </div>
          <div className="push6">
            R$ {money(c.price)} · ★ {c.rating}
            <small>
              库存 {stock.available} · 待入仓 {c.restock}
            </small>
          </div>
        </div>
        <div>
          关键词　{c.keyword}　 /　搜索词　<b>{c.term}</b>
          {c.negative && " · 已否词"}
        </div>
        <div className="row6">
          {entries.map((a) => (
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
        {notice && (
          <div role="status" className="green6">
            {notice}
          </div>
        )}
        {!confirm && (
          <>
            {action === "改主图" ? (
              <div className="row6">
                {Array.from(new Set(readMock("products").map((p) => p.photo))).map((photo) => (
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
              !["暂停", "开启"].includes(action) && (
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
            {confirm ? "确认执行" : "预估影响"} · {action} {valid && describe(action, encoded)}
          </b>
          <br />
          {valid ? impact : "请输入有效且不同于原配置的新值"}
        </div>
        <div className="row6">
          <small>{hint}</small>
          {confirm ? (
            <>
              <button className="btn6 push6" onClick={() => ask(false)}>
                返回修改
              </button>
              <button className="btn6 blue6" onClick={execute}>
                确认执行
              </button>
            </>
          ) : (
            <button className="btn6 blue6 push6" disabled={!valid} onClick={() => ask(true)}>
              提交确认
            </button>
          )}
        </div>
        <h2>近 7 天明细</h2>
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
                <td>{r.sales ? pct(r.spend / r.sales) : unavailable}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2>历史动作</h2>
        {c.history.length ? (
          c.history.map((x) => (
            <div key={x.time}>
              {brt(x.time)}　{x.action}　{describe(x.action, x.value)}
            </div>
          ))
        ) : (
          <small>暂无本地操作</small>
        )}
      </div>
    </Drawer>
  )
}
