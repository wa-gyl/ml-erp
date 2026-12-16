"use client"
import { useOperations } from "@/components/local-operations"
import LocalProducts from "./local-products"
import { BarChart3 } from "lucide-react"
import { dateAt, fmt, records, Row, sum } from "@/lib/bi"
import { Details } from "./details"
import "./report.css"
import "./products.css"

const limits = [5000, 10000, 15000, 20000, Infinity]
const bands = ["低于 50", "50 – 99.99", "100 – 149.99", "150 – 199.99", "200 及以上"]
function totals(items: Row["yesterday"][]) {
  return [
    items.length,
    items.filter((x) => x.active).length,
    sum(items.map((x) => x.price)) / (100 * (items.length || 1)),
    sum(items.map((x) => x.refunds)),
    sum(items.map((x) => x.visits)),
    sum(items.map((x) => x.qty)),
    sum(items.map((x) => x.price * x.qty)) / 100,
  ]
}
function Summary({ items }: { items: Row[] }) {
  const values = totals(items),
    previous = totals(items.map((x) => x.yesterday))
  const distribution = limits.map(
    (max, i) => items.filter((r) => r.price >= (limits[i - 1] || 0) && r.price < max).length,
  )
  return (
    <>
      <div className="productStats">
        {["商品数", "在售数", "平均价 (BRL)", "退货数", "访问数", "今日销量", "今日销售额 (BRL)"].map(
          (label, i) => {
            const delta = previous[i] ? (values[i] / previous[i] - 1) * 100 : 0
            return (
              <div key={label}>
                {label}
                <strong>{items.length || i !== 2 ? fmt(values[i], i === 2 || i === 6) : "—"}</strong>
                <small>
                  环比昨日{" "}
                  <span style={{ color: delta > 0 ? "#098466" : delta < 0 ? "#ce4438" : "inherit" }}>
                    {previous[i]
                      ? (delta > 0 ? "↑ " : delta < 0 ? "↓ " : "") + Math.abs(delta).toFixed(1) + "%"
                      : "—"}
                  </span>
                </small>
              </div>
            )
          },
        )}
      </div>
      <section className="biBox priceBands">
        <h2>
          <BarChart3 size={16} />
          成交价分布 <small>BRL · 按当前分组计数</small>
        </h2>
        {distribution.map((count, i) => (
          <div key={i}>
            <span>{bands[i]}</span>
            <div>
              <i style={{ width: (count * 100) / Math.max(...distribution, 1) + "%" }} />
            </div>
            <b>{count}</b>
            <span>{items.length ? ((count * 100) / items.length).toFixed(1) + "%" : "—"}</span>
          </div>
        ))}
      </section>
    </>
  )
}
export default function Products() {
  return useOperations() ? <LocalProducts /> : <DemoProducts />
}

function DemoProducts() {
  const rows = records(1, 0)
  return (
    <main className="biReport productReport">
      <div className="biHeading">
        <h1>商品分析</h1>
        <span>HLSBRASIL　·　{dateAt()}　·　按筛选结果统计全部页</span>
      </div>
      <Details
        rows={rows}
        history={false}
        days={1}
        start={dateAt()}
        summary={(items) => <Summary items={items} />}
      />
    </main>
  )
}
