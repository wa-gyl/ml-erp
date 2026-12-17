import { useState } from "react"
import Image from "next/image"
import { Download } from "lucide-react"
import { Config, Daily, stats, ratio, unavailable as na, money, pct } from "@/lib/ads"
import { fmt, sum } from "@/lib/bi"
import { stock } from "@/lib/stock-health"
import { useOperations } from "@/components/local-operations"
import { shift } from "@/components/bi/period"
import Compare from "@/components/bi/compare"

const cards = [
  "广告销量",
  "广告销售额 (BRL)",
  "广告花费 (BRL)",
  "广告税费 (BRL)",
  "展现量",
  "点击次数",
  "自然销量",
  "自然销量占比",
  "自然销售额 (BRL)",
  "自然销售额占比",
  "CPC (BRL)",
  "ACOS",
  "ROAS",
  "点击率",
  "转化率",
  "TACOS (ACOAS)",
]
const names = [
  ...cards,
  "广告订单",
  "平均订单广告费",
  "直接销量",
  "间接销量",
  "近两年访问数",
  "总库存",
  "可用库存",
]
const groups = [
  { title: "广告流量", keys: [4, 5, 10, 2, 3, 11, 12, 17, 13] },
  { title: "广告销量", keys: [0, 16, 18, 19, 1, 14, 15] },
  { title: "自然销量", keys: [20, 6, 8, 7, 9] },
  { title: "库存", keys: [21, 22] },
]
const views = ["按时段", "按店铺", "品牌广告", "DSP广告"]
const columns = [
  [],
  cards.slice(0, 11),
  [0, 1, 2, 4, 5, 10, 11, 12, 13, 14].map((i) => cards[i]),
  [
    "曝光次数",
    "点击次数",
    "有效观看次数",
    "完整观看次数",
    "触达人数",
    "CTR",
    "消耗预算 (BRL)",
    "CPM (BRL)",
    "CPC (BRL)",
    "平均频次",
  ],
]
function measures(rows: Daily[]) {
  const s = stats(rows)
  const organicSales = s.total - s.sales
  return rows.length
    ? [
        s.units,
        s.sales,
        s.spend,
        null,
        s.impressions,
        s.clicks,
        s.organic,
        ratio(s.organic, s.units + s.organic),
        organicSales,
        ratio(organicSales, s.total),
        s.cpc,
        s.acos,
        s.roas,
        s.ctr,
        s.conversion,
        s.tacos,
        s.orders,
        s.cpa,
        null,
        null,
        null,
      ]
    : []
}
function format(i: number, v: number | null | undefined) {
  if (v == null) return na
  if ([1, 2, 3, 8, 10, 17].includes(i)) return money(v)
  if ([7, 9, 11, 13, 14, 15].includes(i)) return pct(v)
  return fmt(v, i === 12)
}
function csv(lines: string[][], start: string) {
  const data = lines
    .map((line) =>
      line.map((x) => '"' + (/^[=+@-]/.test(x) ? "'" : "") + x.replaceAll('"', '""') + '"').join(","),
    )
    .join("\r\n")
  const a = document.createElement("a")
  a.download = "商品销售明细-" + start + ".csv"
  a.href = URL.createObjectURL(new Blob(["\ufeff" + data], { type: "text/csv;charset=utf-8" }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export default function Traffic({
  rows,
  previous,
  start,
  length,
  items,
  select,
}: {
  rows: Daily[]
  previous: Daily[]
  start: string
  length: number
  items: Config[]
  select: (name: string) => void
}) {
  const api = useOperations()
  const [metric, pick] = useState(1),
    [view, show] = useState(0),
    [mode, group] = useState(2),
    [search, find] = useState("")
  const store = api?.store ?? "HLSBRASIL"
  const current = measures(rows),
    prior = measures(previous)
  const series = [rows, previous].map((list, j) => {
    const map = new Map<string, Daily[]>()
    for (const r of list) map.set(r.date, [...(map.get(r.date) || []), r])
    return Array.from({ length }, (_, i) => {
      const date = shift(start, i - j * length)
      return { date, value: measures(map.get(date) || [])[metric] ?? null }
    })
  })
  const buckets = new Map<string, Config[]>()
  for (const c of items) {
    if (!c.sku.toLowerCase().includes(search.trim().toLowerCase())) continue
    const key = [api ? null : c.family, c.listing, c.sku][mode] || c.sku
    buckets.set(key, [...(buckets.get(key) || []), c])
  }
  const details = Array.from(buckets, ([id, list]) => {
    const skus = Array.from(new Set(list.map((c) => c.sku)))
    const data = measures(rows.filter((r) => skus.includes(r.sku)))
    const balances = (api?.stock ?? stock).filter((r) => skus.includes(r.sku))
    data[21] =
      api || !balances.length ? null : sum(stock.filter((r) => skus.includes(r.sku)).map((r) => r.onHand))
    data[22] = balances.length ? sum(balances.map((b) => b.available)) : null
    const info = [
      list[0].name,
      skus.join(" / "),
      mode === 0 ? (list[0].family ?? na) : (list[0].listing ?? na),
      store,
    ]
    const values = groups.flatMap((g) => g.keys.map((k) => format(k, data[k])))
    return { id, info, values, item: list[0] }
  })
  function download() {
    csv(
      [
        ["商品名称", "SKU", "ID", "店铺", ...groups.flatMap((g) => g.keys.map((k) => names[k]))],
        ...details.map((r) => [...r.info, ...r.values]),
      ],
      start,
    )
  }
  return (
    <>
      <section className="box6 trafficKpis">
        {cards.map((label, i) => {
          const v = current[i],
            p = prior[i]
          const diff = v == null || !p || (api && !api.report.complete) ? null : (v - p) / p
          return (
            <button
              key={label}
              title={"上期 " + format(i, p)}
              aria-pressed={metric === i}
              onClick={() => {
                pick(i)
                show(0)
              }}
            >
              {label}
              <b className={v == null ? "missing" : ""}>{format(i, v)}</b>
              <small>
                环比{" "}
                <span className={diff == null ? "" : diff > 0 ? "green6" : "red6"}>
                  {diff == null ? (p === 0 ? "—" : na) : (diff > 0 ? "+" : "") + pct(diff)}
                </span>
              </small>
            </button>
          )
        })}
      </section>
      <section className="box6">
        <div className="tabs6">
          {views.map((v, i) => (
            <button key={v} aria-pressed={view === i} onClick={() => show(i)}>
              {v}
            </button>
          ))}
          <small className="push6 mr-4">广告预算仅支持 CBT 店铺 · 本土店暂不支持预算及目标 ROAS 调整</small>
        </div>
        {!view ? (
          <div className="cap6">
            <h2>
              {cards[metric]}
              <span className="push6 text-xs text-blue-600">● 本期</span>
              <span className="text-xs text-orange-500">┄ 上一周期</span>
            </h2>
            <Compare series={series} format={(n) => format(metric, n)} />
          </div>
        ) : (
          <div className="scroll6">
            <table className="nums6 viewTable">
              <thead>
                <tr>
                  <th>店铺</th>
                  {columns[view].map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{store}</td>
                  {columns[view].map((c, i) => (
                    <td key={c}>{view === 1 ? format(i, current[i]) : na}</td>
                  ))}
                </tr>
              </tbody>
            </table>
            {view > 1 && <p className="cap6 dim6">{views[view]}独立报表接口未接入。</p>}
          </div>
        )}
      </section>
      <section className="box6">
        <div className="row6 cap6">
          <h2>商品销售明细 · Product Ads</h2>
          {["按 familyID", "按父体", "按 SKU"].map((label, i) => (
            <button className="btn6" key={label} aria-pressed={mode === i} onClick={() => group(i)}>
              {label}
            </button>
          ))}
          <input
            type="search"
            className="push6"
            aria-label="SKU 搜索"
            value={search}
            placeholder="搜索 SKU"
            onChange={(e) => find(e.target.value)}
          />
          <button
            className="btn6 blue6"
            disabled={!details.length || (mode === 0 && !!api)}
            onClick={download}
          >
            <Download size={14} />
            导出明细
          </button>
        </div>
        {mode === 0 && api ? (
          <p className="empty6">familyID 接口未接入，请按父体或 SKU 查看。</p>
        ) : (
          <div className="scroll6">
            <table className="nums6 salesGrid">
              <thead>
                <tr>
                  <th rowSpan={2}>商品信息 · {store}</th>
                  {groups.map((g) => (
                    <th key={g.title} colSpan={g.keys.length}>
                      {g.title}
                    </th>
                  ))}
                </tr>
                <tr>{groups.flatMap((g) => g.keys.map((k) => <th key={k}>{names[k]}</th>))}</tr>
              </thead>
              <tbody>
                {details.map(({ item: c, id, info, values }) => (
                  <tr key={id}>
                    <td>
                      <button className="row6 text-left" onClick={() => select(c.campaign)}>
                        {c.photo != null && (
                          <Image
                            width={36}
                            height={36}
                            unoptimized
                            src={"/products/" + c.photo + ".jpg"}
                            alt=""
                          />
                        )}
                        <span>
                          {info[0]}
                          <small>
                            {info[1]} · {info[2]}
                          </small>
                        </span>
                      </button>
                    </td>
                    {values.map((v, i) => (
                      <td key={i}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!details.length && <p className="empty6">没有匹配的 SKU</p>}
          </div>
        )}
      </section>
    </>
  )
}
