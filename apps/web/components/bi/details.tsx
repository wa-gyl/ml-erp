"use client"
import Image from "next/image"
import { useState } from "react"
import { CircleHelp, Settings2, Search, Download, ChevronLeft, ChevronRight } from "lucide-react"
import { dateAt, fmt, Row, sum, splitCounts, day } from "@/lib/bi"
import { Drawer, Empty } from "@/components/panel"
import { CardPin } from "./pin"
import { Spark } from "./chart"
const base = ["图片", "操作", "商品名称", "商品ID · SKU", "店铺名称"]
const sales = [
  "最新成交价 (BRL)",
  "商品折扣价 (BRL)",
  "今日销量",
  "今日销售额 (BRL)",
  "今日实际销量",
  "今日实际销售额 (BRL)",
]
const archived = [
  "上架日期",
  "首次入仓时间",
  "首次开单时间",
  "商品状态",
  "近两年访问数",
  "买家访问次数",
  "订单数",
  "销量",
  "销售额 (BRL)",
  "实际销售额 (BRL)",
]
const groups = ["按familyID", "按父体", "按变体", "按SKU"]
function aggregate(rows: Row[], level: number) {
  if (level === 0) return rows
  return rows.flatMap((r) =>
    Array.from({ length: level === 1 ? 2 : 3 }, (_, j) => {
      const n = level === 1 ? 2 : 3
      const units = (v: number) => Math.floor(v / n) + (j < v % n ? 1 : 0)
      const qty = units(r.qty),
        net = qty - units(r.refunds)
      const sku = r.sku + "-" + (j + 1)
      return {
        ...r,
        sku,
        id: r.id + "-" + (j + 1),
        parent: r.parent + "-" + (j + 1),
        color: ["黑色", "白色", "灰色"][j],
        qty,
        refunds:units(r.refunds),
        visits:units(r.visits),
        yesterday:{...r.yesterday,qty:units(r.yesterday.qty),refunds:units(r.yesterday.refunds),visits:units(r.yesterday.visits)},
        net,
      }
    }),
  )
}

export function Details({
  rows,
  summary,
  history,
  start,
  days,
}: {
  summary?:(rows:Row[])=>React.ReactNode
  rows: Row[]
  history: boolean
  start: string
  days: number
}) {
  const metrics = history ? archived : summary?[...sales,"退货数","访问数","状态"]:sales
  const [level, group] = useState(0)
  const [tab, view] = useState("")
  const [slow, threshold] = useState(7)
  const [mode, field] = useState("SKU")
  const [term, search] = useState(""),
    [min, low] = useState(""),
    [max, high] = useState("")
  const [filter, apply] = useState({ mode, term, min, max })
  const [hidden, hide] = useState<string[]>(history ? archived.slice(-2) : [])
  const [custom, settings] = useState(false)
  const [page, setPage] = useState(1)
  const [daily, display] = useState(false)
  const [selected, open] = useState<Row>()
  const [names, edit] = useState<Record<string, string>>({})
  const [draft, rename] = useState("")
  const match = aggregate(rows, level).filter((r) => {
    const value = filter.mode === "SKU" ? r.sku : filter.mode === "商品ID" ? r.id : r.name
    return (
      value.toLowerCase().includes(filter.term.toLowerCase()) &&
      (!filter.min || r.qty >= Number(filter.min)) &&
      (!filter.max || r.qty <= Number(filter.max)) &&
      (!tab || (tab === "zero" ? r.qty === 0 : tab === "daily" || r.last >= (tab === "slow" ? 3 : slow)))
    )
  })
  const pages = Math.max(1, Math.ceil(match.length / 50)),
    current = Math.min(page, pages)
  const part = match.slice((current - 1) * 50, current * 50)
  const dates = Array.from({ length: days }, (_, i) =>
    new Date(Date.parse(history ? start : dateAt()) + i * day).toISOString().slice(0, 10),
  )
  const skuDaily = history && tab === "daily"
  const columns = skuDaily ? dates : metrics.filter((s) => !hidden.includes(s))
  const numeric = (s: string) => skuDaily || metrics.indexOf(s) >= 4
  const dailyTotals = new Map<string, number[]>()
  const dayIndex = new Map(dates.map((s, i) => [s, i]))
  function value(r: Row, s: string) {
    const index = Number(r.family.slice(1)) - 21800
    if (skuDaily) {
      if (!dailyTotals.has(r.sku))
        dailyTotals.set(
          r.sku,
          splitCounts(
            r.qty,
            dates.map((_, i) => (i % 5) + 3),
          ),
        )
      return dailyTotals.get(r.sku)![dayIndex.get(s)!]
    }
    const counts = history
      ? [
          dateAt(-360 - index),
          dateAt(-336 - index),
          dateAt(-329 - index),
          r.qty ? "在售" : "待补货",
          3250 + index * 151,
          r.qty * 9,
          Math.ceil(r.qty * 0.83),
          r.qty,
          (r.qty * r.price) / 100,
          (r.net * r.price) / 100,
        ]
      : [
          r.price / 100,
          Math.round(r.price * 0.94) / 100,
          r.qty,
          (r.qty * r.price) / 100,
          r.net,
          (r.net * r.price) / 100,
          r.refunds,r.visits,r.active?"在售":"下架",
        ]
    return counts[metrics.indexOf(s)]
  }
  const title = (r: Row) => names[r.sku] || r.name + (level >= 2 ? " · " + r.color : "")
  const code = (r: Row) => [r.family, r.parent, r.id, r.sku][level]
  function exportRows() {
    const data = [
      ["商品名称", "商品ID", "SKU", "店铺", groups[level].slice(1), ...columns],
      ...match.map((r) => [title(r), r.id, r.sku, "HLSBRASIL", code(r), ...columns.map((s) => value(r, s))]),
    ]
    const csv = data
      .map((row) =>
        row
          .map(
            (x) =>
              '"' +
              String(x)
                .replace(/^[=+@\-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n")
    const a = document.createElement("a")
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }))
    a.download = "商品交易明细-" + start + ".csv"
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  function switchTab(t: string) {
    view(tab === t ? "" : t)
    setPage(1)
    if (t === "daily") group(3)
  }
  return (
    <>{summary?.(match)}<section className="biBox biDetails">
      <div className="biSection">
        <h2 title="点击商品名称查看分组明细">
          <CircleHelp size={14} />
          {history ? "商品交易明细" : summary?"商品明细":"实时交易订单"}
        </h2>
        <div className="biSwitch">
          {groups.slice(0, history ? 4 : 3).map((g, i) => (
            <button
              key={g}
              aria-pressed={level === i}
              onClick={() => {
                group(i)
                view("")
                setPage(1)
              }}
            >
              {g}
            </button>
          ))}
        </div>
        {history ? (
          <>
            <button className="biLink" aria-pressed={skuDaily} onClick={() => switchTab("daily")}>
              SKU每日表现
            </button>
            <button className="biLink" aria-pressed={tab === "slow"} onClick={() => switchTab("slow")}>
              近3天滞销SKU
            </button>
            <button className="biLink" aria-pressed={tab === "custom"} onClick={() => switchTab("custom")}>
              滞销自定义
            </button>
          </>
        ) : (
          <button className="biLink zero" aria-pressed={tab === "zero"} onClick={() => switchTab("zero")}>
            今日销量为0商品 <b>{aggregate(rows, level).filter((r) => !r.qty).length}</b>
          </button>
        )}
        <div className="biStretch" />
        <button className="biBtn" onClick={() => settings(true)}>
          <Settings2 size={14} />
          自定义指标
        </button>
        {(history||summary) && (
          <button className="biBtn" onClick={exportRows}>
            <Download size={14} />
            导出明细
          </button>
        )}
        <CardPin section="明细表" />
      </div>
      <form
        className="biQuery"
        onSubmit={(e) => {
          e.preventDefault()
          apply({ term: term.trim(), min, max, mode })
          setPage(1)
        }}
      >
        {!history && (
          <>
            销量范围
            <input
              type="number"
              min="0"
              placeholder="最低"
              aria-label="最低销量"
              value={min}
              onChange={(e) => low(e.target.value)}
            />
            —
            <input
              type="number"
              min={min || 0}
              placeholder="最高"
              aria-label="最高销量"
              value={max}
              onChange={(e) => high(e.target.value)}
            />
          </>
        )}
        {tab === "custom" && (
          <>
            连续
            <input
              type="number"
              aria-label="滞销天数"
              min={1}
              value={slow}
              onChange={(e) => threshold(Math.max(1, +e.target.value))}
            />
            天未售出
          </>
        )}
        <select aria-label="搜索字段" value={mode} onChange={(e) => field(e.target.value)}>
          {["SKU", "商品ID", "商品名称"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <input
          type="search"
          aria-label="SKU 搜索"
          placeholder={"请输入" + mode + "搜索"}
          value={term}
          onChange={(e) => search(e.target.value)}
        />
        <button className="biBtn fill">
          <Search size={13} />
          查询
        </button>
        <button
          type="button"
          className="biBtn"
          onClick={() => {
            low("")
            high("")
            search("")
            field("SKU")
            apply({ mode: "SKU", min: "", max: "", term: "" })
            view("")
            setPage(1)
          }}
        >
          重置
        </button>
        <span>共 {match.length} 条</span>
      </form>
      <div className="biScroll">
        <table className="biTable">
          <thead>
            <tr>
              {[...base, ...columns].map((s, i) => (
                <th key={s} className={i < 5 ? "biLeft" : ""}>
                  {s.replace(" (BRL)", "")}
                  {s.includes("(BRL)") && <small>(BRL)</small>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {history && !!part.length && (
              <tr className="biTotal">
                <td colSpan={5}>当页合计</td>
                {columns.map((s) => (
                  <td key={s}>
                    {numeric(s) ? fmt(sum(part.map((r) => Number(value(r, s)))), s.includes("BRL")) : "—"}
                  </td>
                ))}
              </tr>
            )}
            {part.map((r) => (
              <tr key={r.sku}>
                <td>
                  <Image unoptimized alt="" width={32} height={32} src={"/products/" + r.photo + ".jpg"} />
                </td>
                <td>
                  <button
                    onClick={() => {
                      open(r)
                      display(false)
                      rename(title(r))
                    }}
                  >
                    编辑
                  </button>{" "}
                  <button
                    onClick={() => {
                      open(r)
                      display(true)
                    }}
                  >
                    历史
                  </button>
                </td>
                <td>
                  <button
                    className="biProduct"
                    onClick={() => {
                      open(r)
                      display(true)
                    }}
                  >
                    {title(r)}
                  </button>
                  <small>{code(r)}</small>
                </td>
                <td>
                  {r.id}
                  <small>{r.sku}</small>
                </td>
                <td>HLSBRASIL</td>
                {columns.map((s) => {
                  const v = value(r, s)
                  return (
                    <td key={s}>
                      {s === "今日销量" ? (
                        <div className="biQty">
                          <Spark points={r.series} />
                          {v}
                        </div>
                      ) : typeof v === "number" ? (
                        fmt(v, s.includes("BRL"))
                      ) : (
                        v
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!part.length && <Empty label="没有匹配的商品" />}
      <div className="biPages">
        50 条/页{" "}
        <button disabled={current === 1} aria-label="上一页" onClick={() => setPage(current - 1)}>
          <ChevronLeft size={14} />
        </button>
        {current} / {pages}
        <button disabled={current === pages} aria-label="下一页" onClick={() => setPage(current + 1)}>
          <ChevronRight size={14} />
        </button>
      </div>
      {custom && (
        <Drawer title="自定义指标" close={() => settings(false)}>
          <div className="biEdit">
            {metrics.map((s) => (
              <label key={s}>
                <input
                  type="checkbox"
                  checked={!hidden.includes(s)}
                  onChange={() => {
                    view("")
                    hide(hidden.includes(s) ? hidden.filter((h) => h !== s) : [...hidden, s])
                  }}
                />
                {s}
              </label>
            ))}
            <button className="biBtn fill" onClick={() => settings(false)}>
              完成
            </button>
          </div>
        </Drawer>
      )}
      {selected && (
        <Drawer title={daily ? "商品交易历史" : "编辑商品"} close={() => open(undefined)}>
          <div className="biEdit">
            <b>
              {selected.sku} · {code(selected)}
            </b>
            {daily ? (
              <>
                <p>{title(selected)} · 销量</p>
                {splitCounts(
                  selected.qty,
                  dates.map((_, i) => (i % 5) + 3),
                ).map((n, i) => (
                  <p key={i}>
                    {dates[i]}　{n} 件
                  </p>
                ))}
              </>
            ) : (
              <>
                商品名称
                <input type="text" value={draft} onChange={(e) => rename(e.target.value)} />
                <button
                  className="biBtn fill"
                  disabled={!draft.trim()}
                  onClick={() => {
                    edit({ ...names, [selected.sku]: draft.trim() })
                    open(undefined)
                  }}
                >
                  保存本页模拟修改
                </button>
              </>
            )}
          </div>
        </Drawer>
      )}
    </section></>
  )
}
