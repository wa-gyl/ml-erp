"use client"
import { useEffect, useRef } from "react"
import Link from "next/link"
import { Search, X, ChevronDown } from "lucide-react"
export function ProductTabs({ mapping = false }: { mapping?: boolean }) {
  return (
    <section className="tabs">
      <Link aria-current={!mapping ? "page" : undefined} href="/pricing">
        商品列表
      </Link>
      <Link aria-current={mapping ? "page" : undefined} href="/pricing/mapping">
        配对管理
      </Link>
    </section>
  )
}
export function Tabs({
  items,
  current,
  set,
}: {
  items: string[]
  current: string
  set: (s: string) => void
}) {
  return (
    <section className="tabs">
      {items.map((s) => (
        <button key={s} aria-pressed={current === s} onClick={() => set(s)}>
          {s}
        </button>
      ))}
    </section>
  )
}
export function SearchBox({ value, set, label }: { value: string; set: (s: string) => void; label: string }) {
  return (
    <label className="search">
      <Search size={16} />
      <input
        type="search"
        placeholder={label}
        aria-label={label}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  )
}
export function Select({
  value,
  set,
  items,
  label,
}: {
  value: string
  set: (s: string) => void
  items: string[]
  label: string
}) {
  return (
    <label className="pick">
      <select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">{label}</option>
        {items.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <ChevronDown size={14} />
    </label>
  )
}
export function Modal({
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
    <dialog ref={ref} className="p2modal" onCancel={close} aria-label={title}>
      <div className="sheetTitle">
        <h2>{title}</h2>
        <button aria-label="关闭" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function money(v: number) {
  return "R$ " + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
