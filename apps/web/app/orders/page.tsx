"use client"
import { api, useTax } from "@/components/tax"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import Image from "next/image"
import { Info, Clock3, ChevronDown, FileText, Printer, RotateCcw } from "lucide-react"
import { Page, Empty } from "@/components/panel"
import { money, Modal, SearchBox, Select } from "@/components/ops"
import { useLocal } from "@/lib/local"
import { product } from "@/lib/adapter"
import { Order, orderList, queuePaths, queueNames } from "@/lib/operations"

const labels = ["平台", "店铺", "仓库", "包裹类型", "打印状态", "发票", "标签"]
const options = [
  ["Mercado Livre"],
  ["HLSBRASIL"],
  ["南美星 WMS", "Guarulhos WMS", "圣保罗自有仓"],
  ["单件", "多件"],
  ["已打印", "未打印"],
  ["已开票", "未开票"],
  ["Buffering", "加急", "标准", "优先"],
]
const restriction = "Buffering 订单在允许发货日前不可开票，请在 28/12/2026 同步订单后重试。"
const templates = ["未开票订单", "未打印包裹", "优先处理"]
const blank = labels.map(() => "")
function fields(o: Order) {
  return [
    o.platform,
    o.store,
    o.warehouse,
    o.qty > 1 ? "多件" : "单件",
    o.printed ? "已打印" : "未打印",
    o.invoiced ? "已开票" : "未开票",
    o.tag,
  ]
}
function timestamp(offset: number) {
  const minutes = 630 - offset
  return (
    "27/12 " + String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0")
  )
}
function countdown(s: number) {
  if (s <= 0) return "发货超时"
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":")
}
export default function Orders() {
  const queue = queuePaths.indexOf(usePathname().split("/")[2] || "pending")
  const [changes, setChanges] = useLocal<Record<string, Partial<Order>>>("p2.orders", {})
  const [query, search] = useState(""),
    [filters, setFilters] = useState(blank),
    [template, setTemplate] = useState("")
  const [selection, select] = useState<string[]>([]),
    [message, note] = useState("")
  const [more, menu] = useState<Order[]>([])
  const [elapsed, tick] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const timer = setInterval(() => tick(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  const ids = query
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean)
  const { records } = useTax()
  const rows = orderList(changes, records).filter(
    (o) =>
      o.queue === queue &&
      (!ids.length || ids.some((s) => o.id.includes(s))) &&
      filters.every((f, i) => !f || f === fields(o)[i]),
  )
  const picked = rows.filter((o) => selection.includes(o.id))
  function filter(next: string[]) {
    setFilters(next)
    select([])
    note("")
  }
  function apply(name: string) {
    setTemplate(name)
    const next = blank.slice()
    if (name === templates[0]) next[5] = "未开票"
    if (name === templates[1]) next[4] = "未打印"
    if (name === templates[2]) next[6] = "优先"
    filter(next)
  }
  async function act(action: string, group: Order[]) {
    const updated = { ...changes }
    let missing = 0
    let count = 0,
      blocked = 0
    for (const o of group) {
      if (action === "开票" && o.tag === "Buffering") {
        blocked++
        continue
      }
      if ((action === "开票" && o.invoiced) || (action === "打印" && o.printed)) continue
      if (action === "开票" || (action === "3PL" && o.queue === 0)) {
        const sku = records[o.sku]
        if (!sku?.ncm) {
          missing++
          continue
        }
        try {
          await api("skus/" + sku.id + "/invoice-queue", {}, true)
        } catch (err) {
          note((err as Error).message)
          menu([])
          return
        }
      }
      const patch: Partial<Order> =
        action === "开票"
          ? { invoiced: true, queue: o.queue === 1 ? 2 : o.queue }
          : action === "打印"
            ? { printed: true, queue: o.queue === 3 ? 4 : o.queue }
            : action === "3PL"
              ? { agency: false, queue: o.queue === 0 ? 1 : o.queue }
              : action === "搁置"
                ? { queue: 6 }
                : { queue: 0 }
      updated[o.id] = { ...changes[o.id], ...patch }
      count++
    }
    setChanges(updated)
    menu([])
    select([])
    note(
      `模拟${action}完成 ${count} 单` +
        (missing ? ` · NCM_REQUIRED 缺 NCM ${missing} 单` : "") +
        (blocked ? ` · 已拦截 ${blocked} 单 Buffering 订单` : ""),
    )
  }
  return (
    <Page
      title={queueNames[queue] + "订单"}
      actions={<span className="muted">HLSBRASIL　 /　共 {rows.length} 单</span>}
    >
      <section className="panel orderFilters">
        <div>
          <SearchBox
            label="平台订单号，多个用逗号分隔"
            value={query}
            set={(s) => {
              search(s)
              select([])
            }}
          />
          {labels.slice(0, 3).map((label, i) => (
            <Select
              key={label}
              label={label}
              items={options[i]}
              value={filters[i]}
              set={(v) => {
                setTemplate("")
                filter(filters.map((s, j) => (i === j ? v : s)))
              }}
            />
          ))}
        </div>
        <div>
          {labels.slice(3).map((label, i) => (
            <Select
              key={label}
              label={label}
              items={options[i + 3]}
              value={filters[i + 3]}
              set={(v) => {
                setTemplate("")
                filter(filters.map((s, j) => (i + 3 === j ? v : s)))
              }}
            />
          ))}
          <Select label="筛选模板" items={templates} value={template} set={apply} />
          <button
            className="textLink"
            onClick={() => {
              apply("")
              search("")
            }}
          >
            <RotateCcw size={14} />
            重置
          </button>
        </div>
      </section>
      <div className="notice limit">
        <Info size={16} />
        <b>平台限制说明</b>
        {restriction}
      </div>
      <section className="panel orderPanel">
        <div className="tools">
          <span className="muted">已选 {picked.length} 单</span>
          <button className="outlineBtn" disabled={!picked.length} onClick={() => act("开票", picked)}>
            <FileText size={15} />
            批量开票
          </button>
          <button className="outlineBtn" disabled={!picked.length} onClick={() => act("打印", picked)}>
            <Printer size={15} />
            批量打印
          </button>
          <button className="outlineBtn" disabled={!picked.length} onClick={() => menu(picked)}>
            更多操作
            <ChevronDown size={14} />
          </button>
          <span className="muted ml-auto" role="status">
            {message || "仅模拟操作"}
          </span>
        </div>
        <table className="gridtable orders">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="全选订单"
                  checked={rows.length > 0 && picked.length === rows.length}
                  onChange={(e) => select(e.target.checked ? rows.map((o) => o.id) : [])}
                />
              </th>
              {[
                "产品",
                "订单金额",
                "收件人",
                "平台订单号",
                "下单 / 付款 / 剩余",
                "物流方式",
                "状态",
                "操作",
              ].map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={o.id}
                    checked={selection.includes(o.id)}
                    onChange={(e) =>
                      select(e.target.checked ? [...selection, o.id] : selection.filter((id) => id !== o.id))
                    }
                  />
                </td>
                <td>
                  <div className="orderProduct">
                    <Image
                      alt={product(o.sku).name}
                      src={"/products/" + product(o.sku).photo + ".jpg"}
                      width={35}
                      height={35}
                      unoptimized
                    />
                    <div>
                      <b>{o.sku}</b>
                      <small>
                        {money(o.price)} × {o.qty}
                      </small>
                      <small>{o.variant}</small>
                    </div>
                  </div>
                </td>
                <td>
                  <b>{money(o.price * o.qty)}</b>
                </td>
                <td>
                  {o.name}
                  <small>{o.city}</small>
                </td>
                <td>
                  {o.id}
                  <small>
                    <span
                      className={"badge " + (o.tag === "Buffering" ? "amber" : o.tag === "加急" ? "red" : "")}
                    >
                      {o.tag}
                    </span>
                  </small>
                </td>
                <td>
                  <span>下单 {timestamp(o.paid + 3)}</span>
                  <small>付款 {timestamp(o.paid)}</small>
                  {queue !== 5 && (
                    <div className={"timer " + (o.deadline - elapsed < 21600 ? "loss" : "")}>
                      <Clock3 size={13} />
                      {countdown(o.deadline - elapsed)}
                    </div>
                  )}
                </td>
                <td>
                  {o.agency ? "Mercado Envios" : "3PL"}
                  <small>{o.agency ? "Agências · 网点揽件" : o.warehouse}</small>
                </td>
                <td>
                  <span className="badge">{queueNames[o.queue]}</span>
                  <small>{o.printed ? "已打印" : "未打印"}</small>
                </td>
                <td>
                  <div className="orderActions">
                    <button
                      disabled={o.invoiced || o.tag === "Buffering"}
                      title={o.tag === "Buffering" ? restriction : undefined}
                      onClick={() => act("开票", [o])}
                    >
                      {o.invoiced ? "已开票" : "开票"}
                    </button>
                    <button disabled={!o.agency} onClick={() => act("3PL", [o])}>
                      3PL
                    </button>
                    <button onClick={() => menu([o])}>
                      更多
                      <ChevronDown size={12} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty label="暂无匹配订单" />}
      </section>
      {!!more.length && (
        <Modal title={"订单操作 · " + more.length + " 单"} close={() => menu([])}>
          <div className="formBody">
            <p>仅更新本地模拟订单，不会调用物流、税务或打印服务。</p>
            <footer>
              {["打印", "3PL", queue === 6 ? "恢复待分配" : "搁置"].map((a) => (
                <button className="outlineBtn" key={a} onClick={() => act(a, more)}>
                  {a}
                </button>
              ))}
            </footer>
          </div>
        </Modal>
      )}
    </Page>
  )
}
