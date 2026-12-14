"use client"
import Link from "next/link"
import { createContext, useState } from "react"
import { CalendarDays, ChevronDown, Layers, RefreshCw, Search, Store, type LucideIcon } from "lucide-react"
import { usePathname } from "next/navigation"
import { useLocal } from "@/lib/local"
import { stockViews, Order, orderList, queueNames, queuePaths } from "@/lib/operations"
import Diagnostics from "./diagnostics"
import "./tools.css"

export const Filters = createContext({ period: 0, search: "", clear: () => {} })
const groups: Record<string, readonly (readonly string[])[]> = {
  "/pricing": [
    ["商品列表", "/pricing"],
    ["配对管理", "/pricing/mapping"],
  ],
  "/inventory": stockViews,
  "/orders": queueNames.map((name, i) => [name, i === 2 ? "/orders" : "/orders/" + queuePaths[i]]),
}

export function ToolFrame({
  nav,
  orders,
  children,
  count,
}: {
  nav: ReadonlyArray<readonly [string, string, LucideIcon]>
  orders: boolean
  children: React.ReactNode
  count: number
}) {
  const [period, setPeriod] = useState(orders ? 1 : 0)
  const [search, setSearch] = useState("")
  const [changes] = useLocal<Record<string, Partial<Order>>>("p2.orders", {})
  const items = orderList(changes)
  const [updated, setUpdated] = useState("")
  const path = usePathname()
  const settings = path.startsWith("/settings")
  const active = settings ? "/settings" : path === "/orders/pending" ? "/orders" : path
  return (
    <div className="toolsV3">
      <aside className="toolRail">
        <Link className="brand" href="/">
          <Layers size={24} />
          ML ERP
        </Link>
        <nav>
          {nav.map(([name, href, Icon]) => {
            const label = (
              <>
                <Icon size={17} />
                {name}
                {href === "/approvals" && count > 0 && <em>{count}</em>}
              </>
            )
            if (!href)
              return (
                <button disabled key={name}>
                  {label}
                </button>
              )
            if (groups[href])
              return (
                <details key={name} open={orders && href === "/orders"}>
                  <summary>
                    {label}
                    <ChevronDown size={14} />
                  </summary>
                  {groups[href].map(([title, url], index) => (
                    <Link href={url} key={url} aria-current={active === url ? "page" : undefined}>
                      {title}
                      {href === "/orders" && <em>{items.filter((o) => o.queue === index).length}</em>}
                    </Link>
                  ))}
                </details>
              )
            return (
              <Link key={name} href={href} aria-current={active === href ? "page" : undefined}>
                {label}
              </Link>
            )
          })}
        </nav>
        <div className="profile">
          <span>H</span>
          <div>
            店铺管理员<small>Owner</small>
          </div>
        </div>
      </aside>
      <section className="workspace">
        <header className="bar">
          {settings ? (
            <>
              <strong>设置</strong>
              <span className="muted">/　集成管理</span>
            </>
          ) : (
            <>
              <label>
                <Store size={15} />
                <select aria-label="当前店铺">
                  <option>HLSBRASIL</option>
                </select>
              </label>
              <label>
                <CalendarDays size={15} />
                <select
                  aria-label="统计周期"
                  value={period}
                  onChange={(e) => setPeriod(Number(e.target.value))}
                >
                  {["今日", "近 7 天", "近 30 天"].map((v, i) => (
                    <option value={i} key={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className="find">
                <Search size={15} />
                <input
                  type="search"
                  aria-label={orders ? "平台订单号，多个用逗号分隔" : "搜索"}
                  placeholder={orders ? "订单号（逗号分隔）、SKU、收件人" : "搜索异常、待办、SKU 或单号"}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <button
                className="outlineBtn"
                onClick={() => {
                  window.dispatchEvent(new Event("storage"))
                  setUpdated(new Date().toLocaleTimeString("zh-CN", { hour12: false }))
                }}
              >
                <RefreshCw size={14} />
                刷新
              </button>
              <small role="status">{updated && "已刷新 " + updated}</small>
            </>
          )}
          <Diagnostics inventory={false} />
        </header>
        <Filters.Provider value={{ period, search: search.trim().toLowerCase(), clear: () => setSearch("") }}>
          {children}
        </Filters.Provider>
      </section>
    </div>
  )
}
