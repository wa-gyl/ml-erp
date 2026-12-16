"use client"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState, useEffect } from "react"
import { ChevronDown, Settings, Pin, UserRound, Globe2 } from "lucide-react"
import { mainMenu, queues, groups, systemMenu } from "@/lib/bi-nav"
import { Order, orderList } from "@/lib/operations"
import { useLocal } from "@/lib/local"
import { hint } from "@/lib/demo"
import { LocalOperations } from "@/components/local-operations"
import { ToolFrame } from "./tool-frame"

import "./bi.css"
import "./v6.css"

function showHint({ target }: React.SyntheticEvent) {
  const button = target instanceof Element ? target.closest("button") : null
  if (button && !button.title.includes(hint)) button.title = [button.title, hint].filter(Boolean).join(" · ")
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const [apiMode, setApiMode] = useState(false)
  const settings = path.startsWith("/settings")
  const [changes] = useLocal<Record<string, Partial<Order>>>("v6.orders", {})
  const items = orderList(changes)
  const [pinned] = useLocal<string[]>("bi.pinned", [])
  const group = Object.keys(groups).find((name) => groups[name].some(([, to]) => to === path)) || ""
  const [expanded, expand] = useState(group)
  useEffect(() => expand(group), [group, path])
  const area =
    path === "/workbench" ? (
      <ToolFrame key={path} orders={false}>
        {children}
      </ToolFrame>
    ) : settings ? (
      <div className="toolsV3">{children}</div>
    ) : (
      children
    )
  if (apiMode) return <LocalOperations exit={() => setApiMode(false)} />
  return (
    <div className="biShell" onPointerOverCapture={showHint} onFocusCapture={showHint}>
      <header className="biTop">
        <div className="biLogo">
          <svg width="30" height="28" viewBox="0 0 30 28" aria-hidden>
            <path fill="#4394ff" d="M1 13l7-4v15l-7 3zm10-6 7-4v18l-7 4z" />
            <path fill="#74d6ff" d="M21 4l7-4v17l-7 4z" />
          </svg>
          ML ERP <span>BI</span>
        </div>
        <button className="demoTag" onClick={() => setApiMode(true)}>演示数据·本地模拟　切换本地 API</button>
        <span className="demoHint">{hint}</span>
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
        <span className="biAccount">
          <UserRound size={16} />
          HLSBRASIL
        </span>
      </header>
      <aside className="biRail">
        <nav>
          {mainMenu.map(([name, url, Icon]) => {
            const sub = groups[name]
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
                  sub.map(([title, to]) => (
                    <Link
                      key={to}
                      href={to}
                      className="biSub"
                      aria-current={path === to ? "page" : undefined}
                    >
                      {title}
                      {pinned.includes(to) && <Pin size={12} />}
                      {name === "订单管理" && (
                        <small>
                          {
                            items.filter((o) =>
                              to === "/orders" ? ![5, 6].includes(o.queue) : queues[o.queue][1] === to,
                            ).length
                          }
                        </small>
                      )}
                    </Link>
                  ))}
              </div>
            ) : (
              <Link key={name} href={url} aria-current={path === url ? "page" : undefined}>
                {text}
                {pinned.includes(url) && <Pin size={12} />}
              </Link>
            )
          })}
        </nav>
        <div className="biSystem">
          {systemMenu.map(([name, to, Icon]) => (
            <Link key={to} href={to} aria-current={path === to ? "page" : undefined}>
              <Icon size={16} />
              {name}
            </Link>
          ))}
        </div>
        <Link href="/settings" aria-current={settings ? "page" : undefined}>
          <Settings size={16} />
          设置
        </Link>
      </aside>
      <div className="biContent">{area}</div>
    </div>
  )
}
