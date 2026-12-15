"use client"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useState, useEffect, useRef } from "react"
import { ChevronDown, Settings, X, Grid2X2, UserRound, Globe2 } from "lucide-react"
import { mainMenu, queues, shortcuts, trading, titles } from "@/lib/bi-nav"
import { Order, orderList, stockViews } from "@/lib/operations"
import { useLocal } from "@/lib/local"
import { ToolFrame } from "./tool-frame"
import "./bi.css"

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  if (path === "/admin" || path.startsWith("/admin/")) return <>{children}</>
  return <BusinessShell>{children}</BusinessShell>
}

function BusinessShell({ children }: { children: React.ReactNode }) {
  const path = usePathname(),
    router = useRouter()
  const orders = path.startsWith("/orders"),
    inventory = path.startsWith("/inventory"),
    settings = path.startsWith("/settings")
  const [changes] = useLocal<Record<string, Partial<Order>>>("p2.orders", {})
  const items = orderList(changes)
  const [tabs, setTabs] = useState<string[]>(["/"])
  const [pinned, pin] = useLocal<string[]>("bi.pinned", [])
  const [expanded, expand] = useState("交易分析")
  const [open, menu] = useState("")
  const current = useRef<HTMLDivElement>(null)
  const group = orders
    ? "订单管理"
    : inventory || path === "/bi/stock"
      ? "库存管理"
      : trading.some(([, url]) => path === url)
        ? "交易分析"
        : ""
  useEffect(() => {
    setTabs((old) => (old.includes(path) ? old : [...old, path]))
    if (group) expand(group)
    menu("")
  }, [path, group])
  const visible = Array.from(new Set([...pinned, ...tabs, path]))
  useEffect(() => {
    current.current?.scrollIntoView({ inline: "nearest", block: "nearest" })
  }, [path, tabs])
  function close(url: string) {
    const rest = visible.filter((t) => t !== url)
    setTabs(rest)
    if (path === url) router.push(rest.at(-1) || "/")
  }
  const label = (url: string) =>
    titles[url] ||
    stockViews.find(([, u]) => u === url)?.[0] ||
    (url.startsWith("/settings") ? "设置" : "订单管理")
  const area =
    orders || path === "/workbench" ? (
      <ToolFrame key={path} orders={orders}>
        {children}
      </ToolFrame>
    ) : settings ? (
      <div className="toolsV3">{children}</div>
    ) : (
      children
    )
  return (
    <div
      className="biShell"
      onKeyDown={(e) => {
        if (e.key === "Escape") menu("")
      }}
    >
      <header className="biTop">
        <Link href="/" className="biLogo">
          <svg width="30" height="28" viewBox="0 0 30 28" aria-hidden>
            <path fill="#4394ff" d="M1 13l7-4v15l-7 3zm10-6 7-4v18l-7 4z" />
            <path fill="#74d6ff" d="M21 4l7-4v17l-7 4z" />
          </svg>
          ML ERP <span>BI</span>
        </Link>
        <button onClick={() => menu(open === "tools" ? "" : "tools")} aria-expanded={open === "tools"}>
          <Grid2X2 size={16} />
          运营工具
          <ChevronDown size={13} />
        </button>
        <div className="biStretch" />
        <label>
          <Globe2 size={15} />
          <select aria-label="站点">
            <option>Brasil</option>
            <option>多店铺</option>
          </select>
        </label>
        <label>
          <select aria-label="币种">
            <option>巴西雷亚尔 BRL</option>
          </select>
        </label>
        <button onClick={() => menu(open === "user" ? "" : "user")}>
          <UserRound size={16} />
          HLSBRASIL
          <ChevronDown size={13} />
        </button>
      </header>
      {open && (
        <>
          <button className="biVeil" aria-label="关闭菜单" onClick={() => menu("")} />
          <div className={"biDrop " + open}>
            {open === "tools" ? (
              shortcuts.map(([name, url]) => (
                <Link key={url} href={url} onClick={() => menu("")}>
                  {name}
                </Link>
              ))
            ) : (
              <>
                <b>owner · 巴西站</b>
                <Link href="/settings">设置</Link>
              </>
            )}
          </div>
        </>
      )}
      <aside className="biRail">
        <nav>
          {mainMenu.map(([name, url, Icon]) => {
            const sub =
              name === "交易分析"
                ? trading
                : name === "订单管理"
                  ? queues
                  : name === "库存管理"
                    ? [["库存分析", url], ...stockViews]
                    : null
            const text = (
              <>
                <Icon size={16} />
                {name}
              </>
            )
            return sub ? (
              <div key={name}>
                <button
                  aria-expanded={expanded === name}
                  className={group === name ? "parent" : ""}
                  onClick={() => expand(expanded === name ? "" : name)}
                >
                  {text}
                  <ChevronDown size={14} />
                </button>
                {expanded === name &&
                  sub.map(([title, to], i) => (
                    <Link
                      key={to}
                      href={to}
                      className="biSub"
                      aria-current={path === to ? "page" : undefined}
                    >
                      {title}
                      {sub === queues && <small>{items.filter((o) => o.queue === i).length}</small>}
                    </Link>
                  ))}
              </div>
            ) : (
              <Link key={name} href={url} aria-current={path === url ? "page" : undefined}>
                {text}
              </Link>
            )
          })}
        </nav>
        <Link href="/settings" aria-current={settings ? "page" : undefined}>
          <Settings size={16} />
          设置
        </Link>
      </aside>
      <div className="biContent">
        <div className="biTabs">
          {visible.map((url) => (
            <div key={url} ref={url === path ? current : null} className={url === path ? "active" : ""}>
              <Link href={url}>{label(url)}</Link>
              {pinned.includes(url) ? (
                <button title="取消固定" onClick={() => pin(pinned.filter((t) => t !== url))}>
                  ◆
                </button>
              ) : (
                visible.length > 1 && (
                  <button aria-label={"关闭" + label(url)} onClick={() => close(url)}>
                    <X size={12} />
                  </button>
                )
              )}
            </div>
          ))}
        </div>
        {area}
      </div>
    </div>
  )
}
