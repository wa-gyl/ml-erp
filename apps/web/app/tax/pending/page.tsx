"use client"
import { useOperations } from "@/components/local-operations"
import LocalPending from "./local-pending"
import { useState } from "react"
import Image from "next/image"
import { Check, RefreshCw, ClipboardList, CircleCheck } from "lucide-react"
import { Page, Empty } from "@/components/panel"
import "./tax.css"
import { readMock } from "@/lib/adapter"
import sample from "@/mocks/ncm.json"
const taxProducts = readMock("products")

type Candidate = { ncm: string; desc: string; confidence: number; reason: string }
type Item = {
  sku_id: number
  sku: string
  title: string
  status: string
  candidates: Candidate[]
  missing: string[]
}
function Review({ item, update }: { item: Item; update: (action: string, ncm?: string) => void }) {
  const [index, select] = useState(0)
  const { sku, title, status, candidates, missing } = item
  const photo = taxProducts.find((p) => p.sku === sku)?.photo
  const chosen = candidates[index]
  function act(action: string) {
    update(action, chosen?.ncm)
  }
  return (
    <article className="panel ncmCard">
      <header>
        {photo !== undefined && (
          <Image unoptimized alt="" width={42} height={42} src={"/products/" + photo + ".jpg"} />
        )}
        <div>
          <h2>{title}</h2>
          <span>{sku}</span>
        </div>
        <span className="ml-auto">
          {status === "missing" ? "需补参数" : "缺失参数"} · {missing.join("、") || "无"}
        </span>
      </header>
      {status === "ready" && chosen && (
        <div className="choices">
          {candidates.map((c, i) => (
            <button key={c.ncm} aria-pressed={i === index} onClick={() => select(i)}>
              <span>
                <b>{c.ncm}</b>
                <span
                  className={"badge " + (c.confidence >= 0.8 ? "" : c.confidence >= 0.5 ? "amber" : "red")}
                >
                  {Math.round(c.confidence * 100)}%
                </span>
              </span>
              <strong>{c.desc}</strong>
              <small>{c.reason}</small>
            </button>
          ))}
        </div>
      )}
      <footer>
        {status === "ready" ? (
          <>
            <span className="muted">{chosen ? "当前选择　" + chosen.ncm : "目录未命中，请补充商品参数"}</span>
            <button className="textLink ml-auto" onClick={() => act("reject-ncm")}>
              拒绝并标需补参数
            </button>
            <button
              className="outlineBtn"
              disabled={candidates.length < 2}
              onClick={() => select((index + 1) % candidates.length)}
            >
              <RefreshCw size={14} />
              换一个
            </button>
            <button className="primary" disabled={!chosen} onClick={() => act("ncm")}>
              <Check size={16} />
              采纳
            </button>
          </>
        ) : status === "queued" ? (
          "正在后台检索…"
        ) : (
          <button className="outlineBtn" onClick={() => act("suggest-ncm")}>
            {status === "missing" ? "重新建议" : "获取建议"}
          </button>
        )}
      </footer>
    </article>
  )
}
export default function Pending() {
  return useOperations() ? <LocalPending /> : <DemoPending />
}

function DemoPending() {
  const [items, set] = useState<Item[]>(sample)
  const [message, note] = useState("")
  return (
    <Page title="税务待确认">
      <div className="taxNotice">AI 建议，需人工确认；确认人对 NCM 正确性负责</div>
      {message && (
        <div className="taxSuccess">
          <CircleCheck size={16} />
          {message}
        </div>
      )}
      <div className="queueLine">
        <ClipboardList size={18} />
        待确认队列 · {items.length}
        <span className="ml-auto">本地模拟 · 不写入税务字段</span>
      </div>
      {!items.length && <Empty label="暂无待确认商品" />}
      {items.map((item) => (
        <Review
          key={item.sku}
          item={item}
          update={(action, code) => {
            const status = action === "reject-ncm" ? "missing" : "ready"
            set(
              action === "ncm"
                ? items.filter((r) => r !== item)
                : items.map((r) => (r === item ? { ...r, status } : r)),
            )
            note(
              item.sku +
                (action === "ncm"
                  ? " · 模拟采纳 " + code
                  : status === "missing"
                    ? " · 已标记需补参数"
                    : " · 已恢复候选"),
            )
          }}
        />
      ))}
    </Page>
  )
}
