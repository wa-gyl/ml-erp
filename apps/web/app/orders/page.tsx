"use client"
import { stages, nextAction, advance } from "@/lib/fulfillment"
import Link from "next/link"
import { authorized, names, pathFor, Key } from "@/lib/integrations"
import { Filters } from "../tool-frame"
import { OrderDetails, timestamp, countdown } from "@/components/order-table"
import { useContext, useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import Image from "next/image"
import { Info, Clock3, ChevronDown, FileText, Printer, RotateCcw } from "lucide-react"
import { Page, Empty } from "@/components/panel"
import { Modal, Select } from "@/components/ops"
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
export default function Orders() {
  const queue = queuePaths.indexOf(usePathname().split("/")[2] || "pending")
  const [changes, setChanges] = useLocal<Record<string, Partial<Order>>>("p2.orders", {})
  const { search: query, clear } = useContext(Filters)
  const [detail, show] = useState<Order>()
  useEffect(() => select([]), [query])
  const [filters, setFilters] = useState(blank),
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
  const all = orderList(changes)
  const [assigning, assign] = useState<Order>()
  const [warehouse, choose] = useState(options[2][0])
  const [fail, simulate] = useState(false)
  const rows = all.filter(
    (o) =>
      o.queue === queue &&
      (!ids.length || ids.some((s) => [o.id, o.sku, o.name].some((val) => val.toLowerCase().includes(s)))) &&
      filters.every((f, i) => !f || f === fields(o)[i]),
  )
  const picked = rows.filter((o) => selection.includes(o.id))
  function filter(next: string[]) {
    requireAuth(undefined)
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
  const [required, requireAuth] = useState<Key>()
  const [checking, check] = useState(false)
  async function act(action: string, group: Order[]) {
    if (checking) return
    if (action === "3PL") action = "推仓"
    requireAuth(undefined)
    note("")
    menu([])
    const key =
      action === "开票" ? "invoice" : action === "取面单" ? "ml" : action === "推仓" ? "warehouse" : null
    if (key) {
      check(true)
      try {
        if (!(await authorized(key))) {
          requireAuth(key)
          return
        }
      } catch {
        note("无法读取设置，请稍后重试")
        return
      } finally {
        check(false)
      }
    }
    const updated = { ...changes }
    let count = 0,
      failedCount = 0
    const at = new Date().toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Sao_Paulo",
    })
    for (const o of group) {
      const patch = advance(o, action, warehouse)
      if (!patch) continue
      const failed = fail && !o.steps?.at(-1)?.failed && action !== "搁置" && action !== "恢复待分配"
      updated[o.id] = {
        ...changes[o.id],
        ...(failed ? {} : patch),
        steps: [...(o.steps || []), { action, at, failed }],
      }
      if (failed) failedCount++
      count++
    }
    if (!count) {
      note("请按流程处理，检查当前状态及平台限制")
      return
    }
    setChanges(updated)
    simulate(false)
    select([])
    note(
      failedCount
        ? "模拟失败，请点击重试"
        : action +
            "完成 " +
            count +
            " 单" +
            (action === "分仓" ? " · 请到分配结果查看任务" : "") +
            (group.length > count ? "，其余订单不符合条件" : ""),
    )
  }
  function run(o: Order) {
    const previous = o.steps?.at(-1)
    const action = previous?.failed ? previous.action : nextAction(o)
    if (action === "分仓") {
      choose(o.warehouse)
      assign(o)
    } else if (action) void act(action, [o])
    else show(o)
  }
  return (
    <Page
      title={queueNames[queue] + "订单"}
      actions={<span className="muted">HLSBRASIL　 /　共 {rows.length} 单</span>}
    >
      <section className="panel dispatch">
        <div>
          <strong>分仓到发货</strong>
          <span>模拟作业 · 巴西时间</span>
          <label>
            <input type="checkbox" checked={fail} onChange={(e) => simulate(e.target.checked)} />
            模拟下一次失败
          </label>
        </div>
        <ol aria-label="作业进度">
          {stages.map((q, i) => (
            <li key={q} aria-current={queue === q ? "step" : undefined}>
              <i>{i + 1}</i>
              <div>
                <b>
                  {queueNames[q]} · {all.filter((x) => x.queue === q).length}
                </b>
                <small>
                  {
                    [
                      "选择仓库",
                      "生成任务 / 推仓",
                      "开具发票",
                      "取面单 / 打印",
                      "确认出库",
                      "确认揽收",
                      "已揽收",
                    ][i]
                  }
                </small>
              </div>
            </li>
          ))}
        </ol>
      </section>
      {assigning && (
        <Modal title="分仓 · 生成推仓任务" close={() => assign(undefined)}>
          <div className="formBody">
            <p>
              {assigning.id} · {assigning.sku}
            </p>
            <label>
              选择仓库　
              <select className="border p-2" value={warehouse} onChange={(e) => choose(e.target.value)}>
                {options[2].map((w) => (
                  <option key={w}>{w}</option>
                ))}
              </select>
            </label>
            <footer>
              <button
                className="primary"
                onClick={() => {
                  void act("分仓", [assigning])
                  assign(undefined)
                }}
              >
                确认分仓
              </button>
            </footer>
          </div>
        </Modal>
      )}
      <section className="panel orderFilters">
        <div>
          {labels.map((label, i) => (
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
          <Select label="筛选模板" items={templates} value={template} set={apply} />
          <button
            className="textLink"
            onClick={() => {
              apply("")
              clear()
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
      {required && (
        <div className="notice limit" role="alert">
          <Info size={16} />
          请先在设置里完成 {names[required]} 授权
          <Link className="textLink" href={pathFor(required)}>
            前往设置 →
          </Link>
        </div>
      )}
      <section className="panel orderPanel">
        <div className="tools">
          <strong>
            {queueNames[queue]} · {rows.length}
          </strong>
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
                "产品 / 变体",
                "金额 (R$)",
                "收件人",
                "平台订单号",
                "下单 / 付款",
                "剩余发货",
                "物流方式",
                "状态",
                "操作",
              ].map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => {
              const step = o.steps?.at(-1)
              const next = nextAction(o)
              const retry = step?.failed
              return (
                <tr key={o.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={o.id}
                      checked={selection.includes(o.id)}
                      onChange={(e) =>
                        select(
                          e.target.checked ? [...selection, o.id] : selection.filter((id) => id !== o.id),
                        )
                      }
                    />
                  </td>
                  <td>
                    <button className="orderProduct" onClick={() => show(o)} title={product(o.sku).name}>
                      <Image
                        alt=""
                        src={"/products/" + product(o.sku).photo + ".jpg"}
                        width={23}
                        height={23}
                        unoptimized
                      />
                      {o.sku} · {o.variant}
                    </button>
                  </td>
                  <td title={o.price.toFixed(2) + " × " + o.qty}>{(o.price * o.qty).toFixed(2)}</td>
                  <td title={o.city}>{o.name}</td>
                  <td>
                    <button className="idLink" onClick={() => show(o)}>
                      {o.id}
                    </button>{" "}
                    <span
                      className={"flag " + (o.tag === "Buffering" ? "hold" : o.tag === "加急" ? "loss" : "")}
                    >
                      {o.tag}
                    </span>
                  </td>
                  <td title={timestamp(o.paid + 3) + " / " + timestamp(o.paid)}>
                    {timestamp(o.paid + 3).slice(-5)} / {timestamp(o.paid).slice(-5)}
                  </td>
                  <td>
                    {queue === 5 ? (
                      "—"
                    ) : (
                      <div className={"timer " + (o.deadline - elapsed < 21600 ? "loss" : "")}>
                        <Clock3 size={13} />
                        {countdown(o.deadline - elapsed)}
                      </div>
                    )}
                  </td>
                  <td title={o.agency ? "Mercado Envios Agências · 网点揽件" : o.warehouse}>
                    {o.task ? o.warehouse : o.agency ? "网点揽件" : "3PL"}
                    {o.task && <small>{o.task}</small>}
                  </td>
                  <td>
                    <span className="orderState" data-state={step?.failed ? "失败" : queueNames[o.queue]}>
                      {step?.failed
                        ? step.action + "失败"
                        : queue === 4
                          ? "已出库"
                          : queue === 5
                            ? "已揽收"
                            : queue === 3 && o.label
                              ? "已取面单"
                              : queueNames[o.queue]}
                    </span>
                    <small>{step?.at || timestamp(o.paid)}</small>
                  </td>
                  <td>
                    <div className="orderActions">
                      <button
                        className={retry ? "loss" : "textLink"}
                        disabled={checking || (next === "开票" && o.tag === "Buffering")}
                        title={next === "开票" && o.tag === "Buffering" ? restriction : undefined}
                        onClick={() => run(o)}
                      >
                        {retry ? "重试" : next || "详情"}
                      </button>
                      {next !== "开票" && !o.invoiced && ![0, 7, 6].includes(queue) && (
                        <button
                          disabled={o.tag === "Buffering"}
                          title={o.tag === "Buffering" ? restriction : undefined}
                          onClick={() => act("开票", [o])}
                        >
                          开票
                        </button>
                      )}

                      {queue !== 5 && (
                        <button onClick={() => menu([o])}>
                          更多
                          <ChevronDown size={12} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!rows.length && <Empty label="暂无匹配订单" />}
      </section>
      {detail && <OrderDetails order={detail} elapsed={elapsed} close={() => show(undefined)} />}
      {!!more.length && (
        <Modal title={"订单操作 · " + more.length + " 单"} close={() => menu([])}>
          <div className="formBody">
            <p>仅更新本地模拟订单，不会调用物流、税务或打印服务。</p>
            <footer>
              {(queue === 6 ? ["恢复待分配"] : ["取面单", "推仓", "打印", "3PL", "搁置"]).map((a) => (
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
