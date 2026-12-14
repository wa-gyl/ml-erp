"use client"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import {
  FileCheck2,
  LayoutDashboard,
  Package,
  Tags,
  ShoppingBag,
  ChartNoAxesCombined,
  ClipboardCheck,
  Warehouse,
  ChevronDown,
  Check,
  Store,
  Truck,
  Headphones,
  ChevronLeft,
} from "lucide-react"
import { historyLog, readMock } from "@/lib/adapter"
import { useLocal } from "@/lib/local"
import { Order, orderList, queueNames, queuePaths, stockViews } from "@/lib/operations"
import { useTax } from "@/components/tax"
import Diagnostics from "./diagnostics"

const nav = [
  ["工作台", "/", LayoutDashboard],
  ["商品与定价", "/pricing", Package],
  ["税务待确认", "/tax/pending", FileCheck2],
  ["刊登", "", Tags],
  ["订单与售后", "/orders", ShoppingBag],

  ["审批中心", "/approvals", ClipboardCheck],
  ["库存", "/inventory", Warehouse],
  ["采购", "/purchase", Truck],
  ["客服", "/customer", Headphones],
  ["数据看板", "", ChartNoAxesCombined],
] as const

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const [count, setCount] = useState(0)
  const [store, setStore] = useState(false)
  useEffect(() => {
    function update() {
      const log = historyLog()
      setCount(readMock("approvals").filter((a) => !log.some((x) => x.sku === a.sku)).length)
    }
    update()
    window.addEventListener("audit", update)
    window.addEventListener("storage", update)
    return () => {
      window.removeEventListener("audit", update)
      window.removeEventListener("storage", update)
    }
  }, [])
  const inventory = path.startsWith("/inventory")
  const orders = path.startsWith("/orders")
  const [changes] = useLocal<Record<string, Partial<Order>>>("p2.orders", {})
  const { records } = useTax()
  const items = orderList(changes, records)
  const queue = path.split("/")[2] || "pending"
  return (
    <>
      <aside className="rail">
        <Link className="brand" href="/">
          <svg viewBox="0 0 40 40" width="38" height="38" fill="none" aria-hidden>
            <path d="M3 12 19 3l17 9-16 9z" fill="#E2BF53" />
            <path d="M3 17v7l16 9v-7z" fill="white" />
            <path d="M36 17v7l-14 8v-7z" fill="#C9A227" />
          </svg>
          ML ERP
        </Link>
        {inventory || orders ? (
          <div className="subnav">
            <Link className="back" href="/">
              <ChevronLeft size={15} />
              全部模块
            </Link>
            <h2>
              {orders ? <ShoppingBag /> : <Warehouse />}
              {orders ? "订单与售后" : "库存"}
            </h2>
            <nav>
              {orders
                ? queueNames.map((name, i) => (
                    <Link
                      key={name}
                      href={i === 2 ? "/orders" : "/orders/" + queuePaths[i]}
                      aria-current={queuePaths[i] === queue ? "page" : undefined}
                    >
                      {name}
                      <b>{items.filter((o) => o.queue === i).length}</b>
                    </Link>
                  ))
                : stockViews.map(([name, href]) => (
                    <Link key={name} href={href} aria-current={href === path ? "page" : undefined}>
                      {name}
                    </Link>
                  ))}
            </nav>
          </div>
        ) : (
          <nav>
            {nav.map(([name, href, Icon]) => {
              const inner = (
                <>
                  <Icon size={19} />
                  {name}
                  {href === "/approvals" && count > 0 && <b>{count}</b>}
                </>
              )
              return href ? (
                <Link
                  key={name}
                  href={href}
                  aria-current={path === href || path.startsWith(href + "/") ? "page" : undefined}
                >
                  {inner}
                </Link>
              ) : (
                <button key={name} disabled title="后续里程碑开放">
                  {inner}
                </button>
              )
            })}
          </nav>
        )}
        <div className="profile">
          <span>H</span>
          <div>
            店铺管理员<small>Owner</small>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="bar">
          <div className="flex items-center gap-3 relative">
            <button
              className="store"
              aria-expanded={store}
              onClick={() => setStore(!store)}
              onBlur={() => setStore(false)}
            >
              <Store size={18} />
              HLSBRASIL
              <ChevronDown size={15} />
            </button>
            <span className="border-l pl-4 flex items-center gap-2 text-[13px] text-[#6B6B6B]">
              <svg width="20" height="14" viewBox="0 0 20 14" aria-hidden>
                <rect width="20" height="14" rx="2" fill="#25823e" />
                <path d="M2 7L10 1.5 18 7 10 12.5Z" fill="#ffe04e" />
                <circle cx="10" cy="7" r="3.4" fill="#21458a" />
                <path d="M7 6q3 0 6 2" stroke="#fff" fill="none" />
              </svg>
              巴西站
            </span>
            {store && (
              <div className="storeList">
                HLSBRASIL <Check size={16} />
              </div>
            )}
          </div>
          <Diagnostics inventory={false} />
        </header>
        {children}
      </div>
    </>
  )
}
