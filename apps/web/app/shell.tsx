"use client"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useState, useEffect } from "react"
import { ChevronDown, Settings, Pin, UserRound, Globe2 } from "lucide-react"
import { titles, mainMenu, queues, groups, systemMenu } from "@/lib/bi-nav"
import { Order, orderList } from "@/lib/operations"
import { useLocal } from "@/lib/local"
import { hint } from "@/lib/demo"
import { LocalOperations, useOperations, inCodespaces } from "@/components/local-operations"
import { MLStore } from "@/components/ml-store"
import { ToolFrame } from "./tool-frame"

import "./bi.css"
import "./whale.css"
import "./v6.css"

function showHint({ target }: React.SyntheticEvent) {
  const button = target instanceof Element ? target.closest("button") : null
  if (button && !button.title.includes(hint)) button.title = [button.title, hint].filter(Boolean).join(" · ")
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const [apiMode, setApiMode] = useLocal("backend-m2", false)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (location.hostname === "127.0.0.1" && location.search === "?mode=owner") {
      localStorage.setItem("backend-m2", "true")
      location.replace("/")
      return
    }
    setReady(true)
  }, [])
  if (!ready) return <main className="desk">正在读取工作模式…</main>
  const view = <Frame enter={() => setApiMode(true)}>{children}</Frame>
  if (!apiMode && !inCodespaces()) return view
  return <LocalOperations exit={() => {
    if (inCodespaces()) {
      void fetch("/api/v1/settings/session", {method:"DELETE"}).then(() => location.replace("/"))
      return
    }
    void fetch("/api/v1/settings/session", { method: "DELETE" })
    setApiMode(false)
  }}>{view}</LocalOperations>
}

function Frame({children, enter}: {children: React.ReactNode; enter: () => void}) {
  const path = usePathname()
  const api = useOperations()
  const live = ["/", "/bi/ads", "/approvals", "/pricing", "/pricing/mapping", "/tax/pending", "/bi/products", "/aftersales", "/bi/full", "/bi/profit", "/purchase"].includes(path) || path.startsWith("/settings") || path.startsWith("/orders") || path.startsWith("/inventory")
  const router = useRouter()
  const [tabs, setTabs] = useState(["/"])
  const label = (url:string) => url === "/settings/authorization" ? "店铺授权" : titles[url] || (url.startsWith("/settings") ? "设置" : "工作台")
  useEffect(() => setTabs(old => old.includes(path) ? old : [...old,path]), [path])
  useEffect(() => {
    document.querySelector(".workspaceTabs .current")?.scrollIntoView({inline:"nearest",block:"nearest"})
  }, [tabs])
  const settings = path.startsWith("/settings")
  const [changes] = useLocal<Record<string, Partial<Order>>>("v6.orders", {})
  const items = api?.jobs ?? orderList(changes)
  const [pinned] = useLocal<string[]>("bi.pinned", [])
  const group = Object.keys(groups).find((name) => groups[name].some(([, to]) => to === path)) || ""
  const [expanded, expand] = useState(group)
  useEffect(() => expand(group), [group, path])
  const privateApp = inCodespaces()
  const platform = ["/","/orders","/inventory/overview","/bi/products"].includes(path)
  const area =
    privateApp && platform ? <MLStore path={path} key={path}/> :
    privateApp && (!live || path.startsWith("/orders/") || ["/settings/invoice","/settings/warehouse","/inventory/sync"].includes(path)) ?
      <p className="p-5">此模块尚未接入平台数据。<Link href="/" className="text-blue-600">返回店铺</Link></p> :
    path === "/workbench" ? (
      <ToolFrame key={path} orders={false}>
        {children}
      </ToolFrame>
    ) : settings ? (
      <div className="toolsV3">{children}</div>
    ) : (
      children
    )
  return (
    <div className="biShell" onPointerOverCapture={api ? undefined : showHint} onFocusCapture={api ? undefined : showHint}>
      <header className="biTop">
        <div className="biLogo">
          <svg width="30" height="28" viewBox="0 0 30 28" aria-hidden>
            <path fill="#4394ff" d="M1 13l7-4v15l-7 3zm10-6 7-4v18l-7 4z" />
            <path fill="#74d6ff" d="M21 4l7-4v17l-7 4z" />
          </svg>
          ML ERP <span>BI</span>
        </div>
        {api ? <>
          <button className="demoTag" onClick={api.exit}>{inCodespaces() ? "管理员 · 退出登录" : (live ? "本地 API" : "当前页演示") + " · 返回演示模式"}</button>
          <Link style={{marginLeft:12}} href="/approvals">待审批 {api.approvals.filter(a => a.status === "pending").length}</Link>
          {privateApp ? <Link className="ml-4" href="/settings/authorization">店铺授权</Link> : <span className="demoHint">{path==="/settings/authorization"?"真实店铺授权":"业务操作仅本地"}</span>}
        </> : <><button className="demoTag" onClick={enter}>演示数据·本地模拟　切换本地 API</button>
        <span className="demoHint">{hint}</span></>}
        <div className="biStretch" />
        <label>
          <Globe2 size={15} />
          <select aria-label="站点">
            <option>Brasil</option>
            {!privateApp && <option>多店铺</option>}
          </select>
        </label>
        <label>
          <select aria-label="币种">
            <option>巴西雷亚尔 BRL</option>
          </select>
        </label>
        <span className="biAccount">
          <UserRound size={16} />
          {privateApp ? "管理员" : "HLSBRASIL"}
        </span>
      </header>
      <aside className="biRail">
        <nav>
          {mainMenu.map(([name, url, Icon]) => {
            if (privateApp && url.startsWith("/customer")) return null
            const sub = privateApp ? groups[name]?.filter(([,to])=>!to.startsWith("/orders/") && !["/bi/realtime","/bi/history","/inventory/sync"].includes(to)) : groups[name]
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
                      {privateApp && to==="/orders" ? "平台订单" : privateApp && to==="/bi/products" ? "平台商品" : title}
                      {pinned.includes(to) && <Pin size={12} />}
                      {!privateApp && name === "订单管理" && (to==="/orders" || queues.some(q=>q[1]===to)) && (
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
      <div className="biContent">
        <div className="workspaceTabs">{tabs.map((url,i) => <div key={url} className={url===path?"current":""}>
          <Link href={url}>{label(url)}</Link>
          {i>0 && <button aria-label={"关闭"+label(url)} onClick={()=>{
            if(path===url) router.push(tabs[i-1])
            setTabs(tabs.filter(t=>t!==url))
          }}>×</button>}
        </div>)}</div>
        {privateApp && !platform && !settings && live && <p className="px-4 py-2">本地运营记录 · 未同步此模块的平台数据</p>}{area}</div>
    </div>
  )
}
