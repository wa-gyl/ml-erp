"use client"
import { createContext, useState } from "react"
import { CalendarDays, RefreshCw, Search, Store } from "lucide-react"
import "./tools.css"

export const Filters = createContext({ period: 0, search: "", clear: () => {} })

export function ToolFrame({ orders, children }: { orders: boolean; children: React.ReactNode }) {
  const [period, setPeriod] = useState(orders ? 1 : 0)
  const [search, setSearch] = useState("")
  const [updated, setUpdated] = useState("")
  return (
    <div className="toolsV3">
      <header className="bar">
        <label>
          <Store size={15} />
          <select aria-label="当前店铺">
            <option>HLSBRASIL</option>
          </select>
        </label>
        <label>
          <CalendarDays size={15} />
          <select aria-label="统计周期" value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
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
      </header>
      <Filters.Provider value={{ period, search: search.trim().toLowerCase(), clear: () => setSearch("") }}>
        {children}
      </Filters.Provider>
    </div>
  )
}
