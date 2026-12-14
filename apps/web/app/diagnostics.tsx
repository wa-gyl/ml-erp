"use client"

import { useEffect, useRef, useState } from "react"

type Entry = {
  time: string
  source: "frontend" | "backend"
  endpoint: string
  status: number
  trace_id: string
  message: string
  code: string
}

function latest(items: Entry[]) {
  const unique = new Map(items.map(item => [item.trace_id, item]))
  return Array.from(unique.values()).sort((a,b) => Date.parse(b.time) - Date.parse(a.time)).slice(0,50)
}

export default function Diagnostics() {
  const [items, setItems] = useState<Entry[]>([])
  const [toast, setToast] = useState<Entry>()
  const [copied, setCopied] = useState("")
  const [health, setHealth] = useState("正在检查")
  const dialog = useRef<HTMLDialogElement>(null)
  const development = useRef(false)
  const report = useRef<(code: string, message: string, path?: string, status?: number) => void>()

  useEffect(() => {
    const original = window.fetch
    function notify(item: Entry) {
      setItems(old => latest([item, ...old]))
      setToast(item)
    }
    function clientError(code: string, message: string, endpoint = location.pathname, status = 0) {
      const trace_id = crypto.randomUUID().replaceAll("-", "")
      notify({source: "frontend", time: new Date().toISOString(), trace_id, code, message, endpoint, status})
      // Use the original transport so a reporting failure cannot trigger another report.
      void original("/api/v1/client-errors", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({trace_id, code, endpoint, status}), keepalive: true,
      }).catch(() => {})
    }
    report.current = clientError
    const js = () => clientError("JS_ERROR", "页面脚本异常")
    const rejection = () => clientError("REJECTION", "异步操作失败")
    const inventory = (event: Event) => {
      const entries: Entry[] = (event as CustomEvent).detail
      setItems(old => latest([...entries, ...old]))
    }
    window.addEventListener("inventory-dead", inventory)
    window.addEventListener("error", js)
    window.addEventListener("unhandledrejection", rejection)
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href)
      const path = url.pathname
      if (url.origin !== location.origin || !(path.startsWith("/api/") || path === "/healthz")) {
        return original(input, init)
      }
      let response: Response
      try {
        response = await original(input, init)
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          clientError("NETWORK", "接口请求失败", path)
        }
        throw error
      }
      if (!response.ok) {
        const body = await response.clone().json().catch(() => null)
        if (body?.trace_id && body.message) {
          notify({source: "backend", time: new Date().toISOString(), endpoint: path,
            status: response.status, trace_id: body.trace_id, message: body.message, code: body.code})
        } else {
          clientError("NETWORK", "接口请求失败", path, response.status)
        }
      }
      return response
    }
    fetch("/healthz", {cache: "no-store"}).then(r => {
      development.current = r.headers.get("X-Diagnostics") === "enabled"
      setHealth(r.ok ? "服务正常" : "服务异常")
    }).catch(() => setHealth("连接失败"))
    return () => {
      window.fetch = original
      window.removeEventListener("inventory-dead", inventory)
      window.removeEventListener("error", js)
      window.removeEventListener("unhandledrejection", rejection)
    }
  }, [])

  useEffect(() => {
    const id = setTimeout(() => setToast(undefined), 6500)
    return () => clearTimeout(id)
  }, [toast])

  async function open() {
    dialog.current?.showModal()
    setToast(undefined)
    setCopied("")
    if (!development.current) return
    try {
      const response = await fetch("/api/v1/_diag/errors", {cache: "no-store"})
      if (response.ok) {
        const history: Entry[] = await response.json()
        setItems(local => latest([...local, ...history]))
      }
    } catch {
      // The global fetch handler keeps the local history visible when offline.
    }
  }

  async function copy(id: string) {
    try {
      await navigator.clipboard.writeText(id)
      setCopied(id)
    } catch {
      report.current?.("CLIPBOARD", "无法复制，请手动选择")
    }
  }

  return <>
    <header className="absolute inset-x-0 top-0 flex items-center justify-between border-b border-[#dfe6df] px-5 py-5 text-sm text-[#193c31] sm:px-12">
      <div className="flex items-center gap-3 font-semibold">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#193c31] text-amber-300">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
            <path d="M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5"/>
          </svg>
        </span>ML ERP
      </div>
      <div className="flex items-center gap-4">
        <span className="flex items-center gap-2 text-xs">
          <span className={`h-2 w-2 rounded-full ${health === "服务正常" ? "bg-emerald-600" : "bg-amber-500"}`} />{health}
        </span>
        <button onClick={open} className="flex items-center gap-2 rounded-lg border border-[#d4dcd6] bg-white px-3 py-2 hover:bg-stone-50">
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path d="M0 10h5l3-8 4 16 3-8h5"/>
          </svg>诊断{items.length > 0 && <span className="text-red-700">{items.length}</span>}
        </button>
      </div>
    </header>
    {toast && <button role="alert" onClick={open} className="fixed bottom-6 right-6 max-w-[90vw] rounded-xl bg-red-950 p-4 text-left text-sm text-white shadow-lg">
      {toast.message} · 查看诊断
      <span className="block break-all font-mono text-xs text-red-200">{toast.trace_id}</span>
    </button>}
    <dialog ref={dialog} aria-label="诊断" className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-md p-6 text-[#193c31] backdrop:bg-black/25">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">诊断</h2>
        <button onClick={() => dialog.current?.close()}>关闭</button>
      </div>
      <p className="my-4 text-sm text-stone-500">最近 50 条错误 · 点击 trace_id 复制</p>
      {!items.length && <p>暂无错误记录</p>}
      {items.map(item => <article key={item.trace_id} className="space-y-2 border-t py-4 text-sm">
        <div className="flex justify-between text-xs text-stone-500">
          <time>{new Date(item.time).toLocaleString("zh-CN")}</time>
          <span>{item.source === "backend" ? "后端" : "前端"} · {item.status || "无 HTTP 状态"}</span>
        </div>
        <p className="break-all font-semibold">{item.message}</p>
        <p className="break-all font-mono text-xs">{item.endpoint}</p>
        <button className="select-text break-all font-mono text-xs text-teal-700 underline" onClick={() => copy(item.trace_id)}>
          {item.trace_id}{copied === item.trace_id && " 已复制"}
        </button>
      </article>)}
    </dialog>
  </>
}
