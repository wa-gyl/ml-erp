"use client"
import { useEffect, useRef, useState } from "react"
import { CircleAlert, Inbox, X } from "lucide-react"

export function Page({
  title,
  actions,
  children,
}: {
  title: string
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  const [state, setState] = useState("loading")
  const [trace, setTrace] = useState("")
  useEffect(() => {
    const mode = new URLSearchParams(location.search).get("state")
    const timer = setTimeout(() => {
      if (mode === "error") {
        const trace_id = crypto.randomUUID().replaceAll("-", "")
        setTrace(trace_id)
        window.dispatchEvent(
          new CustomEvent("mock-error", {
            detail: {
              trace_id,
              source: "frontend",
              time: new Date().toISOString(),
              endpoint: location.pathname,
              status: 503,
              code: "MOCK_503",
              message: title + "数据加载失败",
            },
          }),
        )
      }
      setState(mode || "ready")
    }, 250)
    return () => clearTimeout(timer)
  }, [title])
  return (
    <main className="p1">
      <div className="titleLine">
        <h1>{title}</h1>
        {state === "ready" && actions}
      </div>
      {state === "loading" ? (
        <div aria-label="加载中" className="skeleton">
          <div />
          <div />
          <div />
          <div />
          <section />
        </div>
      ) : state === "empty" ? (
        <Empty label="暂无数据" />
      ) : state === "error" ? (
        <section className="panel blank">
          <CircleAlert />
          <b>数据加载失败</b>
          <button onClick={() => window.dispatchEvent(new Event("open-diagnostics"))}>
            查看诊断 · {trace}
          </button>
          <button
            className="primary"
            onClick={() => {
              history.replaceState(null, "", location.pathname)
              setState("ready")
            }}
          >
            重试
          </button>
        </section>
      ) : (
        children
      )}
    </main>
  )
}

export function Empty({ label }: { label: string }) {
  return (
    <div className="panel blank">
      <Inbox size={32} />
      {label}
    </div>
  )
}

export function Drawer({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className="sheet"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>
        <div className="sheetTitle">
          <h2>{title}</h2>
          <button onClick={close} aria-label="关闭">
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  )
}
