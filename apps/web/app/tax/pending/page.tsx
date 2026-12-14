"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { Check, RefreshCw, ClipboardList, CircleCheck } from "lucide-react"
import { Page, Empty } from "@/components/panel"
import { api, Notice, OwnerBar, useTax } from "@/components/tax"
import { taxProducts } from "@/lib/taxProducts"

type Candidate = { ncm: string; desc: string; confidence: number; reason: string }
type Item = {
  sku_id: number
  sku: string
  title: string
  status: string
  candidates: Candidate[]
  missing: string[]
}
function Review({ item, update }: { item: Item; update: (message: string) => void }) {
  const [index, select] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, note] = useState("")
  const { sku_id, sku, title, status, candidates, missing } = item
  const photo = taxProducts.find((p) => p.sku === sku)?.photo
  const chosen = candidates[index]
  async function act(action: "ncm" | "suggest-ncm" | "reject-ncm") {
    setBusy(true)
    try {
      await api(
        "skus/" + sku_id + "/" + action,
        action === "ncm" ? { ncm: chosen.ncm } : {},
        action !== "suggest-ncm",
      )
      update(
        action === "ncm"
          ? sku + " · " + chosen.ncm + " 已采纳 · 税务信息齐全"
          : action === "reject-ncm"
            ? sku + " · 已标记需补参数"
            : "",
      )
    } catch (e) {
      note((e as Error).message)
    } finally {
      setBusy(false)
    }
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
            <button key={c.ncm} aria-pressed={i === index} onClick={() => select(i)} disabled={busy}>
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
            <button className="textLink ml-auto" disabled={busy} onClick={() => act("reject-ncm")}>
              拒绝并标需补参数
            </button>
            <button
              className="outlineBtn"
              disabled={busy || candidates.length < 2}
              onClick={() => select((index + 1) % candidates.length)}
            >
              <RefreshCw size={14} />
              换一个
            </button>
            <button className="primary" disabled={busy || !chosen} onClick={() => act("ncm")}>
              <Check size={16} />
              采纳
            </button>
          </>
        ) : status === "queued" ? (
          "正在后台检索…"
        ) : (
          <button className="outlineBtn" disabled={busy} onClick={() => act("suggest-ncm")}>
            {status === "missing" ? "重新建议" : "获取建议"}
          </button>
        )}
      </footer>
      {error && <p role="alert">{error}</p>}
    </article>
  )
}
export default function Pending() {
  const { logged, loading } = useTax()
  const [items, set] = useState<Item[]>()
  const [error, fail] = useState("")
  const [version, reload] = useState(0)
  const [message, note] = useState("")
  useEffect(() => {
    if (!logged) return
    let live = true
    let timer: number
    async function load() {
      try {
        const rows = await api<Item[]>("tax/pending")
        if (!live) return
        set(rows)
        fail("")
        if (rows.some((r) => r.status === "queued")) timer = window.setTimeout(load, 1200)
      } catch (e) {
        if (live) fail((e as Error).message)
      }
    }
    load()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [logged, version])
  function update(text: string) {
    note(text)
    reload((v) => v + 1)
    window.dispatchEvent(new Event("tax-session"))
  }
  const sorted = items?.slice().sort((a, b) => Number(a.status !== "ready") - Number(b.status !== "ready"))
  return (
    <Page
      title="税务待确认"
      actions={
        <Link href="/pricing" className="outlineBtn">
          返回商品列表
        </Link>
      }
    >
      <Notice />
      <OwnerBar />
      {logged && message && (
        <div role="status" className="taxSuccess">
          <CircleCheck size={18} />
          {message}
          <Link className="ml-auto" href="/pricing">
            查看商品 →
          </Link>
        </div>
      )}
      {error ? (
        <button className="outlineBtn" onClick={() => update("")}>
          {error} · 重试
        </button>
      ) : loading || (logged && !sorted) ? (
        <div className="skeleton">
          <section />
        </div>
      ) : !logged ? null : !sorted?.length ? (
        <Empty label="暂无待确认商品" />
      ) : (
        <>
          <div className="queueLine">
            <ClipboardList size={18} />
            <b>待确认队列 · {sorted.length}</b>
            <span className="ml-auto">本地样本目录 · 200 条　 /　按置信度排序</span>
          </div>
          {sorted.map((item) => (
            <Review key={item.sku_id + item.status} item={item} update={update} />
          ))}
        </>
      )}
    </Page>
  )
}
