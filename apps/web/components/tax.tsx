"use client"
import { createContext, useContext, useState, useEffect } from "react"
import { usePathname } from "next/navigation"
import { ShieldCheck } from "lucide-react"

type Sku = { id: number; sku_code: string; name: string; ncm: string | null }
const key = "ncm.owner"
export async function api<T>(path: string, body?: object, approve = false): Promise<T> {
  const token = sessionStorage.getItem(key)
  const response = await fetch("/api/v1/" + path, {
    cache: "no-store",
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(approve ? { "X-Owner-Approve": "true" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (response.status === 401) {
    sessionStorage.removeItem(key)
    window.dispatchEvent(new Event("tax-session"))
  }
  const data = await response.json()
  if (!response.ok) throw new Error(data.message)
  return data
}
const Context = createContext<{
  records: Record<string, Sku>
  logged: boolean
  loading: boolean
  error: string
}>({ records: {}, logged: false, loading: true, error: "" })
export const useTax = () => useContext(Context)
export function TaxProvider({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const [state, set] = useState(useTax())
  useEffect(() => {
    let current = true
    async function load() {
      const logged = !!sessionStorage.getItem(key)
      if (!logged || !/^\/(pricing|tax|orders)/.test(path)) {
        set({ records: {}, logged, loading: false, error: "" })
        return
      }
      try {
        const list = await api<Sku[]>("skus")
        if (current)
          set({
            records: Object.fromEntries(list.map((s) => [s.sku_code, s])),
            logged,
            loading: false,
            error: "",
          })
      } catch (e) {
        if (current)
          set({
            records: {},
            logged: !!sessionStorage.getItem(key),
            loading: false,
            error: (e as Error).message,
          })
      }
    }
    load()
    window.addEventListener("tax-session", load)
    return () => {
      current = false
      window.removeEventListener("tax-session", load)
    }
  }, [path])
  return <Context.Provider value={state}>{children}</Context.Provider>
}
export function OwnerBar() {
  const { logged, error, loading } = useTax()
  const [message, note] = useState("")
  if (loading) return <div className="muted">加载税务状态…</div>
  if (logged && !error) return null
  return (
    <form
      className="ownerLine"
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          if (!logged) {
            const result = await api<{ access_token: string }>("auth/login", {
              username: "owner",
              password: new FormData(e.currentTarget).get("password"),
            })
            sessionStorage.setItem(key, result.access_token)
          }
          window.dispatchEvent(new Event("tax-session"))
        } catch (err) {
          note((err as Error).message)
        }
      }}
    >
      {logged ? (
        error
      ) : (
        <>
          <span>本机税务演示 · owner</span>
          <input
            required
            name="password"
            aria-label="owner 密码"
            type="password"
            placeholder="输入 owner 密码"
          />
        </>
      )}
      <button className="outlineBtn">{logged ? "重试" : "登录"}</button>
      <span role="alert">{message}</span>
    </form>
  )
}
export function Notice() {
  return (
    <div className="taxNotice">
      <ShieldCheck size={17} />
      AI 建议，需人工确认；确认人对 NCM 正确性负责
    </div>
  )
}
