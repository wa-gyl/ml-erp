"use client"

import Link from "next/link"
import { FormEvent, useState } from "react"

type Source = "platform" | "wms"
type Feed = { connected: boolean; minutes: number; time: string | null; failures: number; error: string | null }
type Row = {
  sku: string; item: string | null; variant: string | null; wms_sku: string | null
  quantity: number | null; available: number | null; transit: number | null
  safety: number | null; target: number | null; target_id: number | null
  manual: boolean; issues: string[]
}
type Overview = {
  sources: Record<Source, Feed>; rows: Row[]; own: string[]; stale: boolean
  dead: { time: string; trace_id: string }[]
}
const endpoint = "/api/v1/inventory"
const categories = ["未映射", "链接失效", "疑似超卖", "推送未生效", "连续失败3次"]
const sources = ["platform", "wms"] as const
const button = "rounded-lg bg-[#1c473a] px-4 py-2 text-sm font-medium text-white hover:bg-[#28604f] disabled:cursor-not-allowed disabled:opacity-40"

export default function Inventory() {
  const [token, setToken] = useState("")
  const [data, setData] = useState<Overview>()
  const [filter, setFilter] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [own, setOwn] = useState(false)

  async function load(jwt: string) {
    const result = await fetch(endpoint, {headers:{Authorization:"Bearer " + jwt}, cache:"no-store"})
    if (result.status === 401) {
      setData(undefined)
      setToken("")
    }
    if (!result.ok) return
    const snapshot: Overview = await result.json()
    setData(snapshot)
    const detail = snapshot.dead.map(entry => ({...entry, source:"backend", endpoint,
      status:502, code:"HTTP_502", message:"库存推送失败，已进入死信"}))
    if (detail.length) window.dispatchEvent(new CustomEvent("inventory-dead", {detail}))
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    try {
      const result = await fetch("/api/v1/auth/login", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({username:"owner",password:new FormData(form).get("password")}),
      })
      if (!result.ok) return
      const {access_token} = await result.json()
      form.reset()
      setToken(access_token)
      await load(access_token)
    } finally { setBusy(false) }
  }

  async function action(path = "", row?: Row) {
    if (row && !window.confirm(`${row.manual ? "平台库存已人工改动。确认覆盖？" : "批准平台库存写入？"}\n${row.sku} · ${row.quantity} → ${row.target}`)) return
    setBusy(true)
    setMessage("")
    try {
      if (path) {
        const result = await fetch(endpoint + path, {
          method:"POST", headers: {Authorization:"Bearer " + token, "Content-Type":"application/json",
            ...(row ? {"X-Owner-Approve":"true"} : {})},
          body:row ? JSON.stringify({manual_confirmed:row.manual}) : undefined,
        })
        if (result.ok) {
          const response = await result.json()
          setMessage(row ? (response.status === "done" ? "提交已确认，请同步平台核对库存" : "该目标已有操作记录，请核对状态") : "已同步 " + response.count + " 条记录")
        }
      }
      await load(token)
    } finally { setBusy(false) }
  }

  const rows = data?.rows ?? []
  const failed = data ? sources.filter(k => data.sources[k].failures >= 3) : []
  const visible = rows.filter(row => !filter || row.issues.includes(filter))

  return <main className="min-h-screen bg-[#f6f7f3] px-5 pb-16 pt-28 text-[#193c31] sm:px-12">
    <div className="mx-auto max-w-6xl">
      <Link href="/" className="text-sm text-stone-500">← 工作台</Link>
      <div className="mb-7 mt-3 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">库存管理</h1>
        {token ? <button className={button} disabled={busy} onClick={()=>action()}>刷新视图</button> :
          <form className="flex gap-2" onSubmit={login}>
            <input type="password" name="password" required autoComplete="current-password" aria-label="Owner 密码" placeholder="Owner 密码" className="w-40 rounded-lg border px-3 text-sm"/>
            <button className={button} disabled={busy}>登录</button>
          </form>}
      </div>
      <section className="grid gap-4 md:grid-cols-3">
        {sources.map((source,i) => {
          const feed = data?.sources[source]
          return <article key={source} className="rounded-2xl border bg-white p-5">
            <div className="flex justify-between text-xs text-stone-500">
              <span>{i ? "MCP-B · 只读" : "MCP-A · 审批后写入"}</span>
              <span>每 {feed?.minutes ?? (i ? 5 : 10)} 分钟</span>
            </div>
            <h2 className="my-3 text-lg font-semibold">{i ? "三方仓 · 海外仓 WMS" : "平台仓 · Mercado Livre"}</h2>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-stone-600">{!feed ? "待登录" : !feed.connected ? "未接入" : feed.error ? "同步失败" : feed.time ? new Date(feed.time).toLocaleString("zh-CN") : "尚未同步"}</span>
              <button className={button} disabled={busy || !feed?.connected} onClick={()=>action("/sync/"+source)}>立即同步</button>
            </div>
          </article>
        })}
        <article className="rounded-2xl border border-dashed border-stone-300 p-5">
          <p className="text-xs text-stone-500">预留仓型</p>
          <h2 className="my-3 text-lg font-semibold">自有仓</h2>
          <button className="py-2 text-sm underline underline-offset-4" onClick={()=>setOwn(!own)}>{own ? "返回双源库存" : "查看自有仓 →"}</button>
        </article>
      </section>
      {own ? <section className="mt-7 rounded-xl border bg-white p-8"><h2 className="mb-4 font-bold">自有仓</h2>
        {data?.own.map(code=><p key={code}>{code}</p>)}仅预留仓库档案，暂不参与库存计算。</section> :
      <>
        <h2 className="mb-3 mt-8 text-lg font-semibold">异常清单</h2>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {categories.map(category=>{
            const count = rows.filter(row=>row.issues.includes(category)).length + (category === "连续失败3次" ? failed.length : 0)
            return <button key={category} aria-pressed={filter===category} onClick={()=>setFilter(filter===category ? "" : category)}
              className="flex items-center justify-between rounded-xl border bg-white px-4 py-3 text-sm aria-pressed:border-emerald-800 aria-pressed:bg-emerald-50">
              {category}<b className={count ? "text-red-700" : "text-stone-500"}>{data ? count : "—"}</b>
            </button>
          })}
        </div>
        {failed.map(s=><p key={s} className="mt-2 text-red-700">{s==="platform"?"平台仓":"三方仓"}连续失败 {data?.sources[s].failures} 次</p>)}
        {message && <p role="status" className="mt-3">{message}</p>}
        <div className="mt-7 overflow-hidden rounded-2xl border bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 p-5">
            <h2 className="font-semibold">{filter || "双源库存"}</h2>
            <p className="text-xs text-stone-500">{data?.stale && "缺少有效快照，已暂停写入 · "}在途只展示，不计入可售</p>
          </div>
          <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
            <thead className="bg-[#edf1ed] text-xs"><tr>{["SKU","平台链接 / 变体","WMS SKU","平台挂载","可用","在途","安全库存","目标挂载","异常与审批"].map(h=><th className="p-4 font-medium" key={h}>{h}</th>)}</tr></thead>
            <tbody>{visible.map((r,i)=><tr key={i} className={r.manual?"border-t bg-red-50 text-red-800":"border-t"}>
              {[r.sku,[r.item,r.variant].filter(Boolean).join(" / ") || "—",r.wms_sku,r.quantity,r.available,r.transit,r.safety,r.target].map((cell,j)=><td key={j} className="p-4">{cell ?? "—"}</td>)}
              <td className="p-4"><span className="mr-2 text-red-700">{r.issues.join(" · ")}</span>
                {r.target_id && <button className={button} disabled={busy} onClick={()=>action("/targets/"+r.target_id+"/approve",r)}>{r.manual?"确认覆盖":"审批写入"}</button>}
              </td>
            </tr>)}</tbody>
          </table></div>
          {!visible.length && <p className="py-14 text-center text-sm text-stone-500">{!data?"登录后查看库存与异常":filter?"暂无匹配记录":"暂无库存记录"}</p>}
        </div>
      </>}
    </div>
  </main>
}
