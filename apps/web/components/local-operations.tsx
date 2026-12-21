"use client"
import { createContext, useContext, useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import type { Job } from "@/lib/risk"
import type { Config, Daily, Change, Metrics } from "@/lib/ads"
import type { Insight } from "@/lib/insights/rules"

type Approval = {
  id: number; subject: string; action: string; status: "pending" | "approved" | "rejected"; execution_error: string|null
  before: Record<string, unknown>; after: Record<string, unknown>
  requested_by: string; decided_by: string; created_at: string; decided_at: string
}
type Policy = {
  strategy:string; started:string | null; target_roas:string | null; loss_limit:string | null
  watch_days:number | null; goal_orders:number | null; goal_reviews:number | null
  ctr_floor:string | null; cvr_floor:string | null
}
export type Stage = {
  source:string | null; policy:Policy; listing:string | null; options:Record<string,Policy | null>
  progress:{missing:string[]; elapsed:number; days:number | null; loss:string | null; orders:number | null; reviews:number | null}
}
type Workspace = {
  store: string; now: number; end: string
  report:{ current:Metrics; previous:Metrics; diff:Record<keyof Metrics,number|null>; complete:boolean; daily:(Metrics & {date:string})[] }
  asOf:string; adCount:number; adConclusion: string; adTodos: Insight[]; adHint:string; urgentMinutes: number
  jobs: (Job & { dbId: number; itemName: string; ticket?: {type: string; request: string; state: string} })[]
  stock: {sku: string; warehouse: string; available: number; mapped: boolean}[]
  late: number; syncFailures: number
  configs: (Config & { productAds: {
    target:string|null; sharedEligible:boolean; observation:string; tips:string[]
    economics:{profit:string; margin:string; breakEven:string|null; lower?:string; upper?:string}|null
  }; metrics:Metrics; available:number; stage:Stage; dbId: number; restock: number })[]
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
  propose: (path:string, body:object, method?:string, requestId?:string)=>Promise<string>
  strategy: (id:number, level:string, body:object)=>Promise<string>
  decide: (id: number, approve: boolean) => Promise<string>
  exit: () => void
}
const Context = createContext<Operations | null>(null)
export const useOperations = () => useContext(Context)

export async function request<T>(path: string, body?: object, signal?: AbortSignal, method = "POST", requestId?: string): Promise<T> {
  const response = await fetch("/api/v1/" + path, {
    cache: "no-store", signal,
    method: body ? method : "GET",
    headers: { "Content-Type": "application/json", ...(requestId ? {"Idempotency-Key":requestId} : {}) },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok) throw new Error((response.status === 401 ? (body ? "请核对登录凭证后重新登录" : "请使用 owner 账号登录本地 API") :
    response.status < 500 ? result.message : "本地服务暂不可用，请稍后重试") + (result.trace_id ? " · trace_id " + result.trace_id : ""))
  return result
}
export function message(error: unknown) {
  return error instanceof Error && /[\u4e00-\u9fff]/.test(error.message) ? error.message : "连接失败，请检查本地 API 后重试"
}

export function inCodespaces() {
  return typeof window !== "undefined" && window.location.hostname.endsWith(".app.github.dev")
}

export function LocalOperations({children, exit}: {children: React.ReactNode; exit: () => void}) {
  const path = usePathname()
  const [period, range] = useState<Period>()
  const [setup, setSetup] = useState<boolean>()
  useEffect(() => {
    if (inCodespaces()) request<{available:boolean}>("settings/setup")
      .then(result => setSetup(result.available)).catch(() => setSetup(false))
  }, [])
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

  async function submit(path: string, body: object, method = "POST", requestId?: string) {
    try {
      await request(path, body, undefined, method, requestId)
      reload(x => x + 1)
      return ""
    } catch (e) {
      const text = message(e)
      if (text.includes("登录")) warn(text)
      return text
    }
  }
  if (inCodespaces() && (error || !data || data.query !== query)) return (
    <main className="min-h-screen bg-slate-100 grid place-items-center p-5">
      <section className="w-full max-w-sm rounded-lg border bg-white p-7 shadow-sm">
        <div className="text-blue-700 font-bold">ML ERP　/　巴西站</div>
        <h1 className="text-xl font-semibold my-4">{setup ? "设置管理员账号" : "管理员登录"}</h1>
        {error && setup !== undefined ? <form className="grid gap-4" onSubmit={async e => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          e.currentTarget.querySelector<HTMLInputElement>("[name=password]")!.value = ""
          try {
            if (setup && form.get("password") !== form.get("confirm")) {
              warn("两次密码不一致，请重新输入")
              return
            }
            await request(setup ? "settings/setup" : "settings/session", {username:form.get("username"), password:form.get("password")})
            setSetup(false)
            reload(x => x + 1)
          } catch (err) { warn(message(err)) }
        }}>
          {setup && <p>首次使用，请确认 8080 端口为 Private。设置后将自动登录，无法重复注册。</p>}
          <label>邮箱<input className="mt-1 w-full rounded border p-2" required type="email" name="username" autoComplete="username" /></label>
          <label>密码<input className="mt-1 w-full rounded border p-2" required type="password" name="password" minLength={setup ? 12 : 1} maxLength={256} autoComplete={setup ? "new-password" : "current-password"} /></label>
          {setup && <label>确认密码（12 至 256 位）<input className="mt-1 w-full rounded border p-2" required name="confirm" type="password" autoComplete="new-password" /></label>}
          {!error.startsWith("请使用 owner") && <p className="text-red-700" role="alert">{error}</p>}
          <button className="rounded bg-blue-600 text-white p-2">{setup ? "创建管理员并登录" : "登录"}</button>
        </form> : "正在读取店铺数据…"}
      </section>
    </main>
  )
  if (error || !data || data.query !== query) return <main className="desk">
    <div className="title6"><h1>本地 API · 店铺运营</h1>
      <button className="btn6 push6" onClick={exit}>返回演示模式</button></div>
    {error && setup !== undefined ? <form className="box6 cap6 row6" onSubmit={async e => {
      e.preventDefault()
      const password = new FormData(e.currentTarget).get("password")
      e.currentTarget.reset()
      try {
        await request("settings/session", {username: "owner", password})
        reload(x => x + 1)
      } catch (err) { warn(message(err)) }
    }}>
      <label>owner 密码　<input required name="password" type="password" minLength={setup ? 12 : 1} maxLength={256} autoComplete={setup ? "new-password" : "current-password"} /></label>
          {setup && <label>确认密码（12 至 256 位）<input className="mt-1 w-full rounded border p-2" required name="confirm" type="password" autoComplete="new-password" /></label>}
      <button className="btn6 blue6">登录并读取</button>
      <span role="alert">{error}</span>
      <button type="button" className="btn6" onClick={() => reload(x => x+1)}>重新读取</button>
    </form> : "正在读取店铺数据…"}
  </main>
  return <Context.Provider value={{...data, exit, range, propose: submit,
    period: selected ?? {length:30, end:data.end, preset:30},
    submit: (kind,key,action,value="",retry=false) => submit("ops/approvals", {kind,key,action,value,retry}),
    strategy: (id,level,body) => submit("ops/campaigns/" + id + "/strategy/" + level, body, "PUT"),
    decide: (id, approve) => submit("ops/approvals/" + id + "/decision", {approve}),
  }}>{children}</Context.Provider>
}
