"use client"
import { useContext, useState, useEffect } from "react"
import { ShoppingBag } from "lucide-react"
import { Filters } from "@/app/tool-frame"
import { Order, orderList, queueNames } from "@/lib/operations"
import { useLocal } from "@/lib/local"
import { product } from "@/lib/adapter"
import { money } from "./ops"
import { Drawer, Empty } from "./panel"
export function timestamp(offset: number) {
  const minutes = 630 - offset
  return (
    "27/12 " + String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0")
  )
}
export function countdown(s: number) {
  if (s <= 0) return "发货超时"
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":")
}

export function OrderDetails({
  order: o,
  elapsed,
  close,
}: {
  order: Order
  elapsed: number
  close: () => void
}) {
  const fields = [
    ["平台订单号", o.id],
    ["平台 / 店铺", o.platform + " · " + o.store],
    ["标签", o.tag],
    ["状态", queueNames[o.queue]],
    ["商品", product(o.sku).name],
    ["SKU / 变体", o.sku + " · " + o.variant],
    ["单价 × 数量", money(o.price) + " × " + o.qty],
    ["订单金额", money(o.price * o.qty)],
    ["收件人", o.name],
    ["城市 / 省", o.city],
    ["下单时间", timestamp(o.paid + 3)],
    ["付款时间", timestamp(o.paid)],
    ["剩余发货", o.queue === 5 ? "—" : countdown(o.deadline - elapsed)],
    ["仓库", o.queue === 0 ? "待分配" : o.warehouse],
    ["推仓任务", o.task || "—"],
    ["面单", o.label || o.printed ? "已获取" : "待获取"],
    ["物流方式", o.agency ? "Mercado Envios Agências · 网点揽件" : "3PL"],
    ["发票", o.invoiced ? "已开票" : "未开票"],
    ["打印状态", o.printed ? "已打印" : "未打印"],
  ]
  return (
    <Drawer title="订单详情" close={close}>
      <dl className="orderDetails">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        {o.steps?.map((step, i) => (
          <div key={i}>
            <dt>{step.at}</dt>
            <dd>
              {step.action} · {step.failed ? "失败" : "完成"}
            </dd>
          </div>
        ))}
      </dl>
    </Drawer>
  )
}

export function OrderTable() {
  const { search } = useContext(Filters)
  const [changes] = useLocal<Record<string, Partial<Order>>>("p2.orders", {})
  const [selected, open] = useState<Order>()
  const [elapsed, tick] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const timer = setInterval(() => tick(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  const rows = orderList(changes)
    .filter((o) => [o.id, o.sku, o.variant, o.name, o.city].join(" ").toLowerCase().includes(search))
    .slice(0, 7)
  return (
    <section className="panel orderData">
      <div className="sectionHead">
        <h2>
          <ShoppingBag />
          最近订单
        </h2>
      </div>
      <table>
        <thead>
          <tr>
            {[
              "平台单号",
              "SKU / 变体",
              "金额 (R$)",
              "收件人",
              "下单时间",
              "剩余发货",
              "当前状态",
              "物流方式",
              "打印状态",
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id} onClick={() => open(o)}>
              <td>
                <button>{o.id}</button>
              </td>
              <td>
                {o.sku} · {o.variant}
              </td>
              <td>{(o.price * o.qty).toFixed(2)}</td>
              <td>{o.name}</td>
              <td>{timestamp(o.paid + 3)}</td>
              <td>{o.queue === 5 ? "—" : countdown(o.deadline - elapsed)}</td>
              <td>
                <span className="orderState" data-state={queueNames[o.queue]}>
                  {queueNames[o.queue]}
                </span>
              </td>
              <td>{o.agency ? "网点揽件" : "3PL"}</td>
              <td>{o.printed ? "已打印" : "未打印"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <Empty label="暂无匹配订单" />}
      {selected && <OrderDetails order={selected} elapsed={elapsed} close={() => open(undefined)} />}
    </section>
  )
}
