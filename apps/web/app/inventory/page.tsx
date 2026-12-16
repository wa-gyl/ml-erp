"use client"
import { useOperations } from "@/components/local-operations"
import LocalInventory from "./local"
import StockTable from "./stock-table"
import { stockRule } from "@/lib/insights/rules"
import { defaultRules, safetyOf } from "@/lib/stock-health"
import { useState, useEffect } from "react"
import { usePathname } from "next/navigation"
import { Columns3, Settings2, Info, Warehouse, RefreshCw, TriangleAlert } from "lucide-react"
import { Page, Empty } from "@/components/panel"
import { money, Modal, SearchBox, Tabs } from "@/components/ops"
import { readMock, product } from "@/lib/adapter"
import { pairState, stockViews } from "@/lib/operations"
import { quote } from "@/lib/pricing"
import { useLocal } from "@/lib/local"
import ProductInfo from "@/components/product"

const stock = readMock("stock")
const warehouses = Array.from(new Set(stock.map((s) => s.warehouse)))
const defaults = defaultRules
const columns = ["可用库存", "现有库存", "3 天", "7 天", "15 天", "30 天", "目标挂载", "安全库存"]
const tabs = ["SKU", "组合SKU", "商品分类", "库存状态", "SKU别名", "销售状态"]

export default function Inventory() {
  return useOperations() ? <LocalInventory /> : <DemoInventory />
}

function DemoInventory() {
  const path = usePathname()
  const [risk, setRisk] = useState("")
  useEffect(() => setRisk(new URLSearchParams(location.search).get("risk") || ""), [path])
  const [tab, switchTab] = useState("SKU"),
    [warehouse, setWarehouse] = useState("全部"),
    [search, query] = useState("")
  const [rules, save] = useLocal("p2.rules", defaults),
    [draft, edit] = useState(defaults)
  const [visible, store] = useLocal("p2.columns", columns),
    [chosen, choose] = useState(columns)
  const [links] = useLocal("p2.mapping", readMock("mapping"))
  const [modal, show] = useState("")
  const [sync, setSync] = useState<Record<string, string>>({})
  const rows = stock.map((r) => {
    const p = product(r.sku)
    const safety = safetyOf(r, rules)
    const link = links.find((l) => l.source === r.warehouse && l.unit === r.unit)
    const mapped = link && pairState(link, links) === "已配对"
    const target = mapped ? Math.max(0, Math.min(r.available - safety, r.capacity)) : null
    const low = !!stockRule(r.sku, r.warehouse, r.available, safety)
    const status = !r.available ? "缺货" : low ? "待补货" : "充足"
    const type = r.warehouse.endsWith("自有仓") ? "自有仓" : "三方仓"
    return {
      ...r,
      p,
      safety,
      target,
      status,
      type,
      low,
      value: Math.round(Number(quote(p).fixed) * 100) * r.onHand,
    }
  })
  const scoped = rows.filter((r) => warehouse === "全部" || r.type === warehouse)
  const total = scoped.reduce((n, r) => n + r.value, 0) / 100
  const filtered = scoped.filter(
    (r) =>
      (tab === "SKU" ? !r.p.bom : tab === "组合SKU" ? !!r.p.bom : true) &&
      [r.p.name, r.sku, r.alias, r.warehouse, r.category, r.status, r.sale]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  )
  const title = stockViews.find(([, url]) => url === path)?.[0] || "库存清单"
  if (path !== "/inventory") {
    return (
      <Page title={title}>
        {path === "/inventory/overview" ? (
          <div className="stockDashboard">
            <section className="panel stockTotals">
              {[
                ["现有库存", rows.reduce((n, r) => n + r.onHand, 0)],
                ["可用库存", rows.reduce((n, r) => n + r.available, 0)],
                ["安全库存", rows.reduce((n, r) => n + r.safety, 0)],
                ["在途库存", rows.reduce((n, r) => n + r.transit, 0)],
                ["低库存 SKU", new Set(rows.filter((r) => r.status === "待补货").map((r) => r.sku)).size],
                ["缺货 SKU", new Set(rows.filter((r) => !r.available).map((r) => r.sku)).size],
              ].map(([label, value]) => (
                <div key={label}>
                  {label}
                  <b>{value}</b>
                </div>
              ))}
            </section>
            <div className="stockCards">
              {warehouses.map((w) => {
                const group = rows.filter((r) => r.warehouse === w)
                return (
                  <section key={w} className="panel">
                    <h2>
                      <Warehouse />
                      {w}
                    </h2>
                    <strong>{money(group.reduce((sum, r) => sum + r.value, 0) / 100)}</strong>
                    <p>
                      现有库存 {group.reduce((sum, r) => sum + r.onHand, 0)} 件 · 待补货{" "}
                      {group.filter((r) => r.low).length} 项
                    </p>
                  </section>
                )
              })}
            </div>
            <section className="panel stockRisk">
              <h2>
                库存分析{" "}
                {risk === "low" && (
                  <button className="textLink" onClick={() => setRisk("")}>
                    缺货 / 低库存 ×
                  </button>
                )}
                <small>各仓 SKU · 可用库存与安全库存对比，在途不计入可售</small>
              </h2>
              <table className="gridtable">
                <thead>
                  <tr>
                    {["SKU", "仓库", "可用库存", "安全库存", "在途", "安全库存覆盖率", "状态"].map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .filter((r) => risk !== "low" || r.low)
                    .map((r) => {
                      const ratio = r.safety ? Math.round((100 * r.available) / r.safety) : null
                      return (
                        <tr key={r.warehouse + r.sku}>
                          <td>{r.sku}</td>
                          <td>{r.warehouse}</td>
                          <td>{r.available}</td>
                          <td>{r.safety}</td>
                          <td>{r.transit}</td>
                          <td>
                            <div className="stockBar">
                              <div>
                                <i
                                  style={{
                                    width: Math.min(ratio ?? 0, 100) + "%",
                                    background: r.low ? "#e7a33b" : "#4888fc",
                                  }}
                                />
                              </div>
                              {ratio === null ? "—" : ratio + "%"}
                            </div>
                          </td>
                          <td>
                            <span className={"badge " + (!r.available ? "red" : r.low ? "amber" : "")}>
                              {r.status}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </section>
          </div>
        ) : path === "/inventory/sync" ? (
          <>
            <div className="stockCards">
              {["平台仓 · Mercado Livre", "三方仓 · 海外仓 WMS"].map((name, i) => (
                <section key={name} className="panel">
                  <h2>{name}</h2>
                  <p>
                    每 {i ? 5 : 10} 分钟 · {sync[name] || "模拟数据"}
                  </p>
                  <button
                    className="outlineBtn"
                    onClick={() =>
                      setSync({ ...sync, [name]: "已模拟同步 " + new Date().toLocaleTimeString("zh-CN") })
                    }
                  >
                    <RefreshCw size={15} />
                    立即同步
                  </button>
                </section>
              ))}
            </div>
            <h2 className="my-6">
              异常清单{" "}
              {risk === "sync" && (
                <button className="textLink" onClick={() => setRisk("")}>
                  同步失败 ×
                </button>
              )}
            </h2>
            <div className="panel">
              {readMock("workbench")
                .issues.filter((x) => risk !== "sync" || x[1].includes("同步失败"))
                .map(([label, desc, id, reason]) => (
                  <details key={label} className="syncIssue">
                    <summary>
                      {label} · {desc}　{id}
                    </summary>
                    {reason}
                  </details>
                ))}
            </div>
          </>
        ) : (
          <StockTable key={path} count={path === "/inventory/count"} />
        )}
      </Page>
    )
  }
  const enabled = columns.map((c, i) => (visible.includes(c) ? i : -1)).filter((i) => i >= 0)
  const salesCount = enabled.filter((i) => i >= 2 && i <= 5).length
  const extra = tab !== tabs[0] && tab !== tabs[1]
  return (
    <Page
      title={title}
      actions={
        <div className="rowTools">
          <span className="stockValue">
            现有库存总价值 <b>{money(total)}</b>
          </span>
          <button
            className="primary"
            onClick={() => {
              edit(rules)
              show("补货策略设置")
            }}
          >
            <Settings2 size={16} />
            补货策略设置
          </button>
          <button
            className="outlineBtn"
            onClick={() => {
              choose(visible)
              show("自定义列")
            }}
          >
            <Columns3 size={15} />
            自定义列
          </button>
        </div>
      }
    >
      <Tabs
        items={tabs}
        current={tab}
        set={(s) => {
          switchTab(s)
          query("")
        }}
      />
      <section className="panel">
        <div className="tools">
          <div className="segment">
            {["全部", "自有仓", "三方仓"].map((w) => (
              <button key={w} aria-pressed={warehouse === w} onClick={() => setWarehouse(w)}>
                {w}
              </button>
            ))}
          </div>
          <SearchBox value={search} set={query} label="搜索 SKU、商品或仓库" />
          <span className="muted ml-auto">共 {filtered.length} 条</span>
        </div>
        <div className="tablewrap">
          <table className="gridtable stocks">
            <thead>
              <tr>
                <th rowSpan={2}>商品 / SKU</th>
                <th rowSpan={2}>仓库</th>
                {extra && <th rowSpan={2}>{tab}</th>}
                {enabled
                  .filter((i) => i < 2)
                  .map((i) => (
                    <th rowSpan={2} key={i}>
                      {columns[i]}
                    </th>
                  ))}
                {!!salesCount && (
                  <th className="sold" colSpan={salesCount}>
                    总销量
                  </th>
                )}
                {enabled
                  .filter((i) => i > 5)
                  .map((i) => (
                    <th rowSpan={2} key={i}>
                      {columns[i]}
                    </th>
                  ))}
              </tr>
              <tr>
                {enabled
                  .filter((i) => i >= 2 && i <= 5)
                  .map((i) => (
                    <th key={i}>{columns[i]}</th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.unit}>
                  <td>
                    <ProductInfo product={r.p} />
                  </td>
                  <td>
                    {r.warehouse}
                    <small>{r.type}</small>
                  </td>
                  {extra && <td>{[r.category, r.status, r.alias, r.sale][tabs.indexOf(tab) - 2]}</td>}
                  {enabled.map((i) => (
                    <td key={i} className={i === 7 && r.low ? "low" : i === 6 ? "targetCell" : ""}>
                      {i === 7 && r.low && <TriangleAlert className="inline mr-1" size={13} />}
                      <span
                        title={
                          i === 7
                            ? `覆盖 ${rules[r.warehouse].days} 天，最低保留 ${rules[r.warehouse].min} 件`
                            : i === 6 && r.target === null
                              ? "未映射、冲突或自有仓不挂载"
                              : undefined
                        }
                      >
                        {[r.available, r.onHand, ...r.sales, r.target ?? "—", r.safety][i]}
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!filtered.length && <Empty label="暂无匹配库存" />}
      </section>
      <div className="inventoryHint">
        <Info size={15} />
        可用低于安全库存时提示补货 · 当前 {filtered.filter((r) => r.low).length}{" "}
        项需补货　未映射、冲突和自有仓不计算目标挂载
      </div>
      {modal && (
        <Modal title={modal} close={() => show("")}>
          {modal === "补货策略设置" ? (
            <form
              className="formBody"
              onSubmit={(e) => {
                e.preventDefault()
                save(draft)
                show("")
              }}
            >
              <p className="notice">
                <Info size={16} />
                安全库存取「近 7 日日均销量 × 覆盖天数」四舍五入与最小安全库存中的较大值。
              </p>
              <div className="ruleRow muted">
                <span>仓库</span>
                <span>覆盖天数（天）</span>
                <span>最小安全库存（件）</span>
              </div>
              {warehouses.map((w) => (
                <div className="ruleRow" key={w}>
                  <b>
                    <Warehouse size={16} />
                    {w}
                  </b>
                  {(["days", "min"] as const).map((k) => (
                    <input
                      type="number"
                      required
                      min={0}
                      step={1}
                      key={k}
                      aria-label={w + (k === "days" ? "覆盖天数" : "最小安全库存")}
                      value={Number.isNaN(draft[w][k]) ? "" : draft[w][k]}
                      onChange={(e) => edit({ ...draft, [w]: { ...draft[w], [k]: e.target.valueAsNumber } })}
                    />
                  ))}
                </div>
              ))}
              <footer>
                <button type="button" className="textLink mr-auto" onClick={() => edit(defaults)}>
                  恢复默认
                </button>
                <button type="button" className="outlineBtn" onClick={() => show("")}>
                  取消
                </button>
                <button className="primary">保存设置</button>
              </footer>
            </form>
          ) : (
            <div className="formBody">
              <div className="checkGrid">
                {columns.map((c, i) => (
                  <label key={c}>
                    <input
                      type="checkbox"
                      checked={chosen.includes(c)}
                      onChange={(e) =>
                        choose(e.target.checked ? [...chosen, c] : chosen.filter((v) => v !== c))
                      }
                    />
                    {i > 1 && i < 6 ? "总销量 · " : ""}
                    {c}
                  </label>
                ))}
              </div>
              <footer>
                <button className="outlineBtn" onClick={() => choose(columns)}>
                  全选
                </button>
                <button
                  className="primary"
                  disabled={!chosen.length}
                  onClick={() => {
                    store(chosen)
                    show("")
                  }}
                >
                  保存设置
                </button>
              </footer>
            </div>
          )}
        </Modal>
      )}
    </Page>
  )
}
