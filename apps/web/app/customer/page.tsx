"use client"
import { useState } from "react"
import customer from "@/mocks/customer.json"
import products from "@/mocks/products.json"
import { usePeriod, missing } from "@/components/bi/period"
import { questions } from "./records"

export default function Customer() {
  const period = usePeriod("售前消息")
  const [selected, select] = useState("")
  const [drafts, write] = useState<Record<string, string>>({})
  const items = questions().filter((q) => q.date >= period.from && q.date <= period.to)
  const active = items.find((t) => t.name === selected) || items[0]
  const draft = active ? drafts[active.name] || "" : ""
  const set = (text: string) => write({ ...drafts, [active.name]: text })
  return (
    <main className="desk">
      {period.picker}
      <div className="box6 whChat">
        <div>
          <h2 className="cap6">
            买家问询 <span className="pill6">{items.length}</span>
          </h2>
          {items.map((t) => (
            <button
              key={t.name}
              className="thread"
              aria-pressed={active === t}
              onClick={() => select(t.name)}
            >
              <span className="row6">
                <b>{t.name}</b>
                <span className={"push6 pill6 " + (t.state === "超时" ? "red6" : "")}>{t.state}</span>
              </span>
              <div className="my-1 truncate">{t.zh}</div>
              <small>
                {t.sku}　·　{t.time}
              </small>
            </button>
          ))}
        </div>
        {active ? (
          <article>
            <h2>
              {active.name}
              <small className="push6">Mercado Livre · {active.date}</small>
            </h2>
            <p className="mt-2">
              {products.find((p) => p.sku === active.sku)?.name ?? missing}　{active.sku}
            </p>
            <blockquote>
              <small>买家原文 · pt-BR</small>
              {active.question}
              <hr className="my-2" />
              <small>中文译文 · 本地词库</small>
              {active.zh}
            </blockquote>
            <div className="row6">
              <h2>快捷回复</h2>
              {customer.templates.map(([label, text]) => (
                <button className="btn6" key={label} onClick={() => set(text)}>
                  {label}
                </button>
              ))}
            </div>
            <textarea
              aria-label="回复草稿"
              value={draft}
              className="w-full my-3"
              rows={4}
              placeholder="选择模板或输入葡语草稿"
              onChange={(e) => set(e.target.value)}
            />
            <h2>
              草稿预览 <small>仅本页预览，不发送给买家</small>
            </h2>
            <blockquote className="break-words whitespace-pre-wrap">{draft || "尚未输入回复"}</blockquote>
          </article>
        ) : (
          <p className="empty6">所选日期没有咨询</p>
        )}
      </div>
    </main>
  )
}
