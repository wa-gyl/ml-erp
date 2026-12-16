"use client"
import { useOperations } from "@/components/local-operations"
import LocalAftersales from "./local"
import Image from "next/image"
import { useState, useEffect } from "react"
import { Languages, ClipboardList, MessageCircle, ClipboardCheck } from "lucide-react"
import { Page, Empty } from "@/components/panel"
import { Tabs } from "@/components/ops"
import { readMock } from "@/lib/adapter"
import { detect, translate } from "@/lib/translation_adapter"
import { useLocal } from "@/lib/local"
import support from "@/mocks/support.json"
import "./aftersales.css"
const states = ["全部", "待处理", "处理中", "已完成", "超时"]
const products = readMock("products")
type Edit = { state: string; agent: string; note: string }
export default function Aftersales() {
  return useOperations() ? <LocalAftersales /> : <DemoAftersales />
}

function DemoAftersales() {
  const [filter, set] = useState("全部")
  const [order, setOrder] = useState("")
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    if (params.get("risk") === "late") set("超时")
    setOrder(params.get("order") || "")
  }, [])
  const [id, select] = useState("")
  const [edits, save] = useLocal<Partial<Record<string, Edit>>>("v5.tickets", {})
  const [draft, write] = useState<Record<string, string>>({})
  const rows = support.cases
    .map((t) => ({ ...t, agent: t.state === "待处理" ? "未分配" : "Loja BR", note: "", ...edits[t.id] }))
    .filter((t) => (!order || t.id === order) && (filter === "全部" || t.state === filter))
  const ticket = rows.find((t) => t.id === id) || rows[0]
  const p = ticket && products[ticket.product]
  const input = ticket ? (draft[ticket.id] ?? support.templates[0][1]) : ""
  const lang = detect(input),
    target = lang === "pt-BR" ? "zh-CN" : "pt-BR"
  function update(change: Partial<Edit>) {
    const { id, state, agent, note } = ticket
    save({ ...edits, [id]: { state, agent, note, ...change } })
    if (change.state) {
      set("全部")
      select(id)
    }
  }
  return (
    <Page title="售后消息" actions={<span className="muted">Mercado Livre　/　巴西时间 · 模拟工单</span>}>
      {order && (
        <div className="mb-3">
          订单 #{order}　
          <button className="textLink" onClick={() => setOrder("")}>
            清除订单筛选
          </button>
        </div>
      )}
      <Tabs
        items={states}
        current={filter}
        set={(v) => {
          set(v)
          select("")
        }}
      />
      {!ticket ? (
        <Empty label="暂无符合条件的工单" />
      ) : (
        <section className="afterDesk">
          <aside className="panel">
            <h2>
              <ClipboardList size={16} />
              工单列表 <small>{rows.length} 条</small>
            </h2>
            {rows.map((t) => (
              <button className="caseRow" key={t.id} aria-current={ticket === t} onClick={() => select(t.id)}>
                <div>
                  <b>{t.name}</b>
                  <span className="caseFlag" data-state={t.state}>
                    {t.state}
                  </span>
                </div>
                <div>
                  #{t.id}　·　{products[t.product].sku}
                </div>
                <div>
                  {t.type}
                  <time>{t.time}</time>
                </div>
              </button>
            ))}
          </aside>
          <article className="panel">
            <h2>
              <MessageCircle size={16} />
              {ticket.name}{" "}
              <span className="caseFlag" data-state={ticket.state}>
                {ticket.state}
              </span>
              <small>
                订单 #{ticket.id}　{ticket.time}
              </small>
            </h2>
            <div className="caseBody">
              <div className="caseProduct">
                <Image src={"/products/" + p.photo + ".jpg"} width={48} height={48} alt={p.name} />
                <div>
                  <b>{p.name}</b>
                  <small>
                    {p.sku}　·　{ticket.shipping}
                  </small>
                </div>
                <strong>R$ {ticket.price}</strong>
              </div>
              <div className="caseQuestion">
                <p>
                  <small>pt-BR</small>
                  {ticket.text}
                </p>
                <p>
                  <small>zh-CN</small>
                  {translate(ticket.text, "pt-BR", "zh-CN")}
                </p>
              </div>
              <div>
                <b>{ticket.type}</b>　{ticket.request}
              </div>
              <div className="caseActions">
                <label>
                  处理人
                  <select value={ticket.agent} onChange={(e) => update({ agent: e.target.value })}>
                    {["未分配", "Loja BR", "Ana", "Pedro"].map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </select>
                </label>
                <button
                  onClick={() =>
                    update(
                      ticket.state === "处理中"
                        ? { state: "已完成" }
                        : { state: "处理中", agent: ticket.agent === "未分配" ? "Loja BR" : ticket.agent },
                    )
                  }
                >
                  <ClipboardCheck size={15} />
                  {ticket.state === "处理中"
                    ? "标记完成"
                    : ticket.state === "已完成"
                      ? "重新处理"
                      : "开始处理"}
                </button>
              </div>
              <label>
                内部备注
                <input
                  placeholder="添加处理备注，自动保存到本机"
                  value={ticket.note}
                  onChange={(e) => update({ note: e.target.value })}
                />
              </label>
              <div className="caseReplies">
                <b>快捷回复</b>
                {support.templates.map(([label, value]) => (
                  <button key={label} onClick={() => write({ ...draft, [ticket.id]: value })}>
                    {label}
                  </button>
                ))}
              </div>
              <textarea
                aria-label="回复预览"
                value={input}
                onChange={(e) => write({ ...draft, [ticket.id]: e.target.value })}
              />
              <div className="casePreview">
                <Languages size={16} />
                <b>
                  {lang} → {target}
                </b>
                {input.trim()
                  ? translate(input, lang, target) || "离线词库暂无译文，请改用快捷模板。"
                  : "请输入中文或葡语"}
              </div>
              <small>本地模拟互译 · 仅预览，不向买家发送消息</small>
            </div>
          </article>
        </section>
      )}
    </Page>
  )
}
