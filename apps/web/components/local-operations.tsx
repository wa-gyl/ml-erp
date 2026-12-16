"use client"
import { createContext, useContext, useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import type { Job } from "@/lib/risk"
import type { Config, Daily, Change } from "@/lib/ads"
import type { Insight } from "@/lib/insights/rules"

type Approval = {
  id: number; subject: string; action: string; status: "pending" | "approved" | "rejected"
  before: Record<string, unknown>; after: Record<string, unknown>
  requested_by: string; decided_by: string; created_at: string; decided_at: string
}
type Workspace = {
  store: string; now: number; end: string
  adConclusion: string; highConclusion: string; urgentMinutes: number
  jobs: (Job & { dbId: number; itemName: string; ticket?: {type: string; request: string; state: string} })[]
  stock: {sku: string; warehouse: string; available: number; mapped: boolean}[]
  late: number; syncFailures: number
  configs: (Config & { dbId: number; negative: boolean; restock: number })[]
  rows: (Daily & {dbId: number})[]
  history: (Change & {dbId: number})[]
  findings: Insight[]
}
type Period = {length: number; end: string; preset: number}
type Operations = Workspace & {
  approvals: Approval[]
  period: Period
  range: (period: Period) => void
  submit: (kind: "campaign" | "order", key: number, action: string, value?: string, retry?: boolean) => Promise<string>
  decide: (id: number, approve: boolean) => Promise<string>
  exit: () => void
}
const Context = createContext<Operations | null>(null)
export const useOperations = () => useContext(Context)

async function request<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/v1/" + path, {
    cache: "no-store", signal,
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(response.status === 401 ? (body ? "请核对登录凭证后重新登录" : "请使用 owner 账号登录本地 API") :
    response.status < 500 ? result.message : "本地服务暂不可用，请稍后重试")
  return result
}
function message(error: unknown) {
  return error instanceof Error && /[\u4e00-\u9fff]/.test(error.message) ? error.message : "连接失败，请检查本地 API 后重试"
}

export function LocalOperations({children, exit}: {children: React.ReactNode; exit: () => void}) {
  const path = usePathname()
  const [period, range] = useState<Period>()
  const [version, reload] = useState(0)
  const [error, warn] = useState("")
  const [data, set] = useState<Workspace & { approvals: Approval[]; query: string }>()
  const selected = path === "/bi/ads" ? period : undefined
  const query = "ops/workspace" + (selected ? "?days=" + selected.length + "&end=" + selected.end : "")
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    function load() {
      Promise.all([request<Workspace>(query, undefined, signal), request<Approval[]>("ops/approvals", undefined, signal)])
        .then(([snapshot, approvals]) => {
          if (!signal.aborted) {
            set({ ...snapshot, approvals, query })
            warn(snapshot.store ? "" : "尚未初始化店铺，请先导入本地数据")
          }
        }).catch(e => { if (!signal.aborted) warn(message(e)) })
    }
    load()
    const timer = setInterval(load, 60000)
    return () => { clearInterval(timer); controller.abort() }
  }, [query, version, path])

  async function submit(path: string, body: object) {
    try {
      await request("ops/approvals" + path, body)
      reload(x => x + 1)
      return ""
    } catch (e) {
      const text = message(e)
      if (text.includes("登录")) warn(text)
      return text
    }
  }
  if (error || !data || data.query !== query) return <main className="desk">
    <div className="title6"><h1>本地 API · 店铺运营</h1>
      <button className="btn6 push6" onClick={exit}>返回演示模式</button></div>
    {error ? <form className="box6 cap6 row6" onSubmit={async e => {
      e.preventDefault()
      const password = new FormData(e.currentTarget).get("password")
      e.currentTarget.reset()
      try {
        await request("settings/session", {username: "owner", password})
        reload(x => x + 1)
      } catch (err) { warn(message(err)) }
    }}>
      <label>owner 密码　<input required name="password" type="password" autoComplete="current-password" /></label>
      <button className="btn6 blue6">登录并读取</button>
      <span role="alert">{error}</span>
      <button type="button" className="btn6" onClick={() => reload(x => x+1)}>重新读取</button>
    </form> : "正在读取店铺数据…"}
  </main>
  return <Context.Provider value={{...data, exit, range,
    period: selected ?? {length:30, end:data.end, preset:30},
    submit: (kind,key,action,value="",retry=false) => submit("", {kind,key,action,value,retry}),
    decide: (id, approve) => submit("/" + id + "/decision", {approve}),
  }}>{children}</Context.Provider>
}
