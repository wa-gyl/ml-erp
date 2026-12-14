"use client"
import { useContext, useEffect, useState } from "react"
import Link from "next/link"
import { ChevronLeft, ChevronRight, ShoppingBag } from "lucide-react"
import { Filters } from "@/app/tool-frame"
import { readMock } from "@/lib/adapter"
import { Drawer, Empty } from "./panel"

const orders = readMock("orders")
type Order = (typeof orders)[number]
const tabs = ["全部", "待发货", "已发货", "已取消"]
const headers = [
  "平台单号",
  "SKU / 变体",
  "金额 (R$)",
  "省 / 城市",
  "下单时间",
  "发货倒计时",
  "当前状态",
  "物流方式",
  "追踪号",
]
function status(o: Order) {
  if (o.status === "cancelled") return "已取消"
  if (["shipped", "delivered"].includes(o.shipping.status)) return "已发货"
  return o.status === "paid" ? "待发货" : o.status
}
// The local snapshot uses São Paulo time. Keep the clock running across filters and refreshes.
const snapshot = "2026-12-27T10:30:00-03:00"
const start = Date.now()
function remaining(o: Order, elapsed: number) {
  if (status(o) !== "待发货" || !o.shipping.deadline) return "—"
  const seconds = Math.floor((Date.parse(o.shipping.deadline) - Date.parse(snapshot)) / 1000) - elapsed
  if (seconds <= 0) return "已超时"
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":")
}
function cells(o: Order, elapsed: number) {
  const date = o.date_created
  return [
    o.id,
    o.sku + " · " + o.variant,
    (o.price * o.qty).toFixed(2),
    o.city.split(" · ").reverse().join(" · "),
    date.slice(5, 10) + " " + date.slice(11, 16),
    remaining(o, elapsed),
    status(o),
    o.shipping.method,
    o.shipping.tracking_number || "—",
  ]
}
export function OrderTable({ preview = false }: { preview?: boolean }) {
  const { period, search, revision } = useContext(Filters)
  const [tab, select] = useState("全部")
  const [current, go] = useState(1)
  const [selected, open] = useState<Order>()
  const [elapsed, tick] = useState(0)
  useEffect(() => {
    const update = () => tick(Math.floor((Date.now() - start) / 1000))
    update()
    const timer = setInterval(update, 1000)
    return () => clearInterval(timer)
  }, [revision])
  useEffect(() => go(1), [period, search, tab])
  const since = Date.parse(snapshot.slice(0, 10) + "T00:00:00-03:00") - [0, 6, 29][period] * 86400000
  const list = orders.filter(
    (o) =>
      Date.parse(o.date_created) >= since &&
      [o.id, o.sku, o.variant, o.city, o.shipping.tracking_number].join(" ").toLowerCase().includes(search),
  )
  const rows = list.filter((o) => tab === "全部" || status(o) === tab)
  const size = preview ? 7 : 15
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const page = Math.min(pages, current)
  return (
    <section className="panel orderData">
      {preview ? (
        <div className="sectionHead">
          <h2>
            <ShoppingBag />
            最近订单
          </h2>
          <Link href="/orders" className="textLink">
            全部订单 <ChevronRight size={14} />
          </Link>
        </div>
      ) : (
        <div className="statusTabs">
          {tabs.map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => select(t)}>
              {t}
              <span>{t === "全部" ? list.length : list.filter((o) => status(o) === t).length}</span>
            </button>
          ))}
          <small>Mercado Livre · 巴西时间 (BRT)</small>
        </div>
      )}
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice((page - 1) * size, page * size).map((o) => (
            <tr key={o.id} onClick={() => open(o)}>
              {cells(o, elapsed).map((v, i) => (
                <td key={headers[i]}>
                  {i === 0 ? (
                    <button>{v}</button>
                  ) : i === 6 ? (
                    <span className="orderState" data-state={v}>
                      {v}
                    </span>
                  ) : i === 5 && v !== "—" && !/^(0[6-9]|[1-9])/.test(v) ? (
                    <span className="loss">{v}</span>
                  ) : (
                    v
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <Empty label="暂无匹配订单" />}
      {!preview && (
        <footer>
          共 {rows.length} 条　每页 {size} 条
          <button aria-label="上一页" disabled={page === 1} onClick={() => go(page - 1)}>
            <ChevronLeft size={14} />
          </button>
          {Array.from({ length: pages }, (_, i) => (
            <button key={i} aria-current={page === i + 1 ? "page" : undefined} onClick={() => go(i + 1)}>
              {i + 1}
            </button>
          ))}
          <button aria-label="下一页" disabled={page === pages} onClick={() => go(page + 1)}>
            <ChevronRight size={14} />
          </button>
        </footer>
      )}
      {selected && (
        <Drawer title="订单详情" close={() => open(undefined)}>
          <dl>
            {cells(selected, elapsed).map((v, i) => (
              <div key={headers[i]}>
                <dt>{headers[i]}</dt>
                <dd>{v}</dd>
              </div>
            ))}
            <div>
              <dt>ML 订单状态</dt>
              <dd>{selected.status}</dd>
            </div>
            <div>
              <dt>ML 物流状态</dt>
              <dd>{selected.shipping.status}</dd>
            </div>
          </dl>
        </Drawer>
      )}
    </section>
  )
}
