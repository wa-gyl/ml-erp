"use client"
import { usePeriod, Stats } from "@/components/bi/period"
import { questions, useTickets } from "../records"

export default function Summary() {
  const period = usePeriod("总结")
  const rows = [
    ...questions().map((q) => ({ ...q, kind: "售前", complaint: false })),
    ...useTickets().map((t) => ({ ...t, topic: t.type, kind: "售后" })),
  ].filter((r) => r.date >= period.from && r.date <= period.to)
  function count(items: typeof rows) {
    return [
      items.filter((t) => t.kind === "售前"),
      items.filter((t) => t.kind === "售后"),
      items.filter((t) => t.complaint),
      items.filter((t) => ["待处理", "未读"].includes(t.state)),
      items.filter((t) => t.state === "超时"),
    ].map((a) => a.length)
  }
  const labels = ["咨询量", "售后工单", "其中投诉", "待处理", "超时"]
  const topics = Array.from(new Set(rows.map((t) => t.topic)))
    .map((topic) => rows.filter((t) => t.topic === topic))
    .sort((a, b) => b.length - a.length)
  return (
    <main className="desk">
      {period.picker}
      <Stats labels={labels} values={count(rows)} />
      <section className="box6">
        <h2 className="cap6">
          客服日报 <small>按巴西日期 · 投诉包含在售后工单中 · 待处理含未读咨询，仅展示有记录的日期</small>
        </h2>
        <table className="nums6">
          <thead>
            <tr>
              {["日期", ...labels].map((l) => (
                <th key={l}>{l}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from(new Set(rows.map((t) => t.date)))
              .sort()
              .reverse()
              .map((d) => (
                <tr key={d}>
                  <td>{d}</td>
                  {count(rows.filter((t) => t.date === d)).map((n, i) => (
                    <td key={i}>{n}</td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty6">暂无客服记录</p>}
      </section>
      <section className="box6">
        <h2 className="cap6">常见问题</h2>
        <table>
          <thead>
            <tr>
              <th>主题</th>
              <th>来源</th>
              <th>问题示例</th>
              <th>次数</th>
            </tr>
          </thead>
          <tbody>
            {topics.map((group) => {
              const t = group[0]
              return (
                <tr key={t.topic}>
                  <td>{t.topic}</td>
                  <td>{t.kind}</td>
                  <td>{"zh" in t ? t.zh : t.request}</td>
                  <td>{group.length}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>
    </main>
  )
}
