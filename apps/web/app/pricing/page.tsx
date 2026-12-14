"use client"
import Link from "next/link"
import { Sparkles } from "lucide-react"
import { api, Notice, OwnerBar, useTax } from "@/components/tax"
import { taxProducts } from "@/lib/taxProducts"
import { useState } from "react"
import Image from "next/image"
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calculator,
  ChevronDown,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from "lucide-react"
import { Product, product as findProduct, readMock } from "@/lib/adapter"
import { quote } from "@/lib/pricing"
import { Drawer, Empty, Page } from "@/components/panel"
import { ProductTabs } from "@/components/ops"
import ProductInfo from "@/components/product"

const rows = taxProducts.map((p) => ({ ...p, ...quote(p), type: p.bom ? "组合SKU" : "SKU" }))
const fields = {
  sku: "SKU",
  name: "商品名称",
  type: "类型",
  fixed: "成本 (R$)",
  price: "建议挂牌价",
  margin: "净利率",
  status: "状态",
}
type Key = keyof typeof fields
function CalculatorPanel({ product }: { product: Product }) {
  const [draft, set] = useState<Product>(product)
  let result, error
  try {
    result = quote(draft)
  } catch (e) {
    error = (e as Error).message
  }
  const field = (label: string, v: number, update: (n: number) => void) => (
    <input
      aria-label={label}
      type="number"
      min="0"
      step="any"
      value={Number.isNaN(v) ? "" : v}
      onChange={(e) => update(e.target.valueAsNumber)}
    />
  )
  const dimensions = (key: "box" | "carton") => (
    <div className="dimensions">
      {draft[key].map((v, i) => (
        <div key={i}>
          {field((key === "box" ? "包装" : "外箱") + ["长", "宽", "高", "装箱数"][i], v, (n) =>
            set({ ...draft, [key]: draft[key].map((a, j) => (i === j ? n : a)) }),
          )}
        </div>
      ))}
    </div>
  )
  return (
    <div className="calc">
      <ProductInfo product={product} />
      {product.bom && (
        <section className="bom">
          <h3>子件清单 · BOM</h3>
          {product.bom.map((part) => (
            <div key={part.sku}>
              <ProductInfo product={findProduct(part.sku)} />
              <b>× {part.qty}</b>
            </div>
          ))}
        </section>
      )}
      <div className="inputs">
        <label>单件重量 (kg){field("单件重量", draft.weight, (n) => set({ ...draft, weight: n }))}</label>
        <label>采购成本 (CNY){field("采购成本", draft.cost, (n) => set({ ...draft, cost: n }))}</label>
      </div>
      <div className="field">包装尺寸 (cm) · 长 × 宽 × 高{dimensions("box")}</div>
      <div className="field">外箱尺寸 (cm) · 长 × 宽 × 高 / 装箱数{dimensions("carton")}</div>
      <p className="muted">头程按外箱体积和装箱数分摊，单件包装尺寸仅留档。</p>
      <div className="sectionHead">
        <h3>成本明细</h3>
        <button className="textLink" onClick={() => set(product)}>
          <RotateCcw size={14} />
          重置
        </button>
      </div>
      {result ? (
        <>
          <dl>
            {[
              ["头程", result.freight],
              ["打包费", result.packing],
              ["尾程", result.delivery],
              ["固定成本", result.fixed],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>R$ {v}</dd>
              </div>
            ))}
          </dl>
          <section className="output" aria-live="polite">
            <div>
              <span>建议挂牌价</span>
              <strong>R$ {result.price.toFixed(2)}</strong>
            </div>
            <div>
              <span>净利</span>
              <b>R$ {result.profit}</b>
            </div>
            <div>
              <span>净利率</span>
              <b>{result.margin}%</b>
            </div>
          </section>
        </>
      ) : (
        <p className="loss py-5" role="alert">
          {error}
        </p>
      )}
      <p className="muted">佣金 12%　广告 15%　损耗 2%　目标净利率 {draft.targetMargin}%</p>
    </div>
  )
}

export default function Pricing() {
  const [selected, setSelected] = useState<Product>()
  const [sort, setSort] = useState<Key>()
  const [asc, setAsc] = useState(true)
  const [filter, setFilter] = useState("")
  const [search, setSearch] = useState("")
  const { records, logged } = useTax()
  const [ids, pick] = useState<number[]>([])
  const [busy, posting] = useState(false)
  const [result, note] = useState("")
  const visible = rows
    .filter((p, i) => i < readMock("products").length || records[p.sku])
    .filter(
      (p) =>
        (!filter || filter === p.status) &&
        (p.sku + p.name).toLowerCase().includes(search.trim().toLowerCase()),
    )
  const available = visible.flatMap((p) => {
    const s = records[p.sku]
    return s && !s.ncm ? [s.id] : []
  })
  const chosen = available.filter((id) => ids.includes(id))
  async function enqueue() {
    posting(true)
    try {
      const data = await api<{ queued: number }>("tax/batch", { sku_ids: chosen })
      note(data.queued + " 件已进入后台队列")
      pick([])
    } catch (e) {
      note((e as Error).message)
    } finally {
      posting(false)
    }
  }
  if (sort)
    visible.sort((a, b) => {
      const diff = ["price", "fixed", "margin"].includes(sort)
        ? Number(a[sort]) - Number(b[sort])
        : String(a[sort]).localeCompare(String(b[sort]), "zh", { numeric: true })
      return asc ? diff : -diff
    })
  return (
    <Page
      title="商品与定价"
      actions={
        <div className="rowTools">
          <button className="outlineBtn" onClick={() => setSelected(visible[0] || rows[0])}>
            <Calculator size={16} />
            定价试算器
          </button>
          <button
            className="primary"
            disabled={chosen.length < 20 || chosen.length > 50 || busy}
            onClick={enqueue}
          >
            <Sparkles size={16} />
            AI 补全税务信息
          </button>
        </div>
      }
    >
      <ProductTabs />
      <Notice />
      <OwnerBar />
      <section className="panel catalog types taxList">
        <div className="tools">
          <label className="search">
            <Search size={16} />
            <input
              type="search"
              value={search}
              placeholder="搜索 SKU 或商品名称"
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label className="outlineBtn dropdown">
            <SlidersHorizontal size={15} />
            <select aria-label="状态筛选" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">全部状态</option>
              <option>已定价</option>
              <option>待调价</option>
            </select>
            <ChevronDown size={14} />
          </label>
          <span className="muted ml-auto" role="status">
            {result || "已选 " + chosen.length + " / " + available.length + " 件 · 每批 20–50 件"}
          </span>
          <Link href="/tax/pending" className="textLink">
            待确认队列 →
          </Link>
        </div>
        <table>
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="全选待补全商品"
                  disabled={!available.length}
                  checked={!!available.length && chosen.length === available.length}
                  onChange={(e) => {
                    note("")
                    pick(e.target.checked ? available : [])
                  }}
                />
              </th>
              {(Object.keys(fields) as Key[]).map((key) => {
                const Icon = sort === key ? (asc ? ArrowUp : ArrowDown) : ArrowUpDown
                return (
                  <th key={key} aria-sort={sort === key ? (asc ? "ascending" : "descending") : "none"}>
                    <button
                      onClick={() => {
                        setAsc(sort !== key || !asc)
                        setSort(key)
                      }}
                    >
                      {fields[key]}
                      <Icon size={13} />
                    </button>
                  </th>
                )
              })}
              <th>税务信息</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => (
              <tr
                className={chosen.includes(records[p.sku]?.id) ? "picked" : ""}
                key={p.sku}
                onClick={() => setSelected(p)}
              >
                <td onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    aria-label={p.sku}
                    disabled={!records[p.sku] || !!records[p.sku].ncm}
                    checked={chosen.includes(records[p.sku]?.id)}
                    onChange={(e) => {
                      note("")
                      const id = records[p.sku].id
                      pick(e.target.checked ? [...chosen, id] : chosen.filter((n) => n !== id))
                    }}
                  />
                </td>
                <td>{p.sku}</td>
                <td>
                  <button>
                    <Image alt="" width={38} height={38} unoptimized src={"/products/" + p.photo + ".jpg"} />
                    {p.name}
                  </button>
                </td>
                <td>{p.bom ? <span className="badge amber">{p.type}</span> : p.type}</td>
                <td>{p.fixed}</td>
                <td>R$ {p.price.toFixed(2)}</td>
                <td>{p.margin}%</td>
                <td>
                  <span className={"badge " + (p.status === "待调价" ? "amber" : "")}>{p.status}</span>
                </td>
                <td>
                  {records[p.sku]?.ncm ? (
                    <span className="badge">税务信息齐全</span>
                  ) : logged ? (
                    "待确认"
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && <Empty label="未找到匹配的商品" />}
      </section>
      {selected && (
        <Drawer title="定价试算器" close={() => setSelected(undefined)}>
          <CalculatorPanel product={selected} />
        </Drawer>
      )}
    </Page>
  )
}
