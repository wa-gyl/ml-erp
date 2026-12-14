"use client"
import { useState } from "react"
import { Copy, Check, MessageSquareText } from "lucide-react"
import { Page, Empty } from "@/components/panel"
import { SearchBox, Tabs } from "@/components/ops"
import ProductInfo from "@/components/product"
import { readMock, product } from "@/lib/adapter"

const { items, templates } = readMock("customer")
export default function Customer() {
  const [state, filter] = useState("全部"),
    [query, search] = useState(""),
    [name, pick] = useState(""),
    [copied, mark] = useState("")
  const rows = items.filter(
    (r) =>
      (state === "全部" || r.state === state) &&
      [r.name, r.question, r.zh, r.sku].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  )
  const item = rows.find((r) => r.name === name) || rows[0]
  const badge = (state: string) => (
    <span className={"badge " + (state === "超时" ? "red" : state === "未读" ? "amber" : "")}>{state}</span>
  )
  return (
    <Page
      title="平台问询"
      actions={
        <span className="muted">
          Mercado Livre　 /　{items.filter((r) => r.state === "未读").length} 条未读
        </span>
      }
    >
      <Tabs
        items={["全部", "未读", "已回复", "超时"]}
        current={state}
        set={(s) => {
          filter(s)
          pick("")
          mark("")
        }}
      />
      <section className="panel inquiries">
        <div className="inbox">
          <div className="tools">
            <SearchBox label="搜索买家、SKU 或问题" value={query} set={search} />
          </div>
          {rows.map((r) => (
            <button
              className="thread"
              aria-pressed={r === item}
              key={r.name}
              onClick={() => {
                pick(r.name)
                mark("")
              }}
            >
              <span className="avatar">
                {r.name
                  .split(" ")
                  .map((s) => s[0])
                  .join("")}
              </span>
              <span>
                <span className="person">
                  <b>{r.name}</b>
                  {badge(r.state)}
                  <time>{r.time}</time>
                </span>
                <span className="question">{r.question}</span>
              </span>
            </button>
          ))}
          {!rows.length && <Empty label="暂无匹配问询" />}
        </div>
        {item ? (
          <article className="preview">
            <div className="person">
              <h2>{item.name}</h2>
              {badge(item.state)}
              <time>{item.time}</time>
            </div>
            <ProductInfo product={product(item.sku)} />
            <section className="bubble">
              <p lang="pt-BR">{item.question}</p>
              <div>{item.zh}</div>
            </section>
            <h2>
              <MessageSquareText size={16} />
              快捷回复模板
            </h2>
            {templates.map(([title, body]) => (
              <button
                className="template"
                title="复制模板"
                key={title}
                onClick={async () => {
                  await navigator.clipboard.writeText(body)
                  mark(title)
                }}
              >
                <span>
                  <b>{title}</b>
                  <small lang="pt-BR">{body}</small>
                </span>
                {copied === title ? <Check size={16} /> : <Copy size={16} />}
              </button>
            ))}
            <p className="muted" role="status">
              {copied ? "已复制「" + copied + "」" : "点击模板可复制回复内容，不会发送消息"}
            </p>
          </article>
        ) : (
          <Empty label="选择问询查看详情" />
        )}
      </section>
    </Page>
  )
}
