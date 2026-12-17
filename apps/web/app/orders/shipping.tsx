"use client"
import { useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { Printer, RefreshCw, Boxes } from "lucide-react"
import { useOperations } from "@/components/local-operations"
import { Drawer } from "@/components/panel"
import { brt } from "@/lib/demo"
import { product } from "@/lib/adapter"
import { titles } from "@/lib/bi-nav"
import { queueNames, queuePaths } from "@/lib/operations"
import { Job, remaining, useJobs } from "@/lib/risk"
import "./shipping.css"

type Work = {
  wave?: string
  progress?: string
  ordered?: number
  paidAt?: number
  tag?: string
  channel?: string
  template?: string
}
type Row = Job & { work?: Work; dbId?: number; itemName?: string; invoiceState?: string; printState?: string }
const missing = "接口未接入"
const tabs = ["待开票", "开票中", "开票失败", "上传中", "上传失败"]
const invoice = (o: Row) =>
  o.failure === "开票失败"
    ? "开票失败"
    : o.invoiced
      ? "已开票"
      : o.invoiceState && o.invoiceState !== "未开票"
        ? o.invoiceState
        : "待开票"
const print = (o: Row) => (o.printed ? "已打印" : o.printState === "失败" ? "失败" : "未打印")
const invoiceAction: Record<string, string> = { 开票中: "开始上传", 上传失败: "开始上传", 上传中: "完成上传" }
const nextStep: Record<string, string> = { 待拣货: "拣货", 待分拣: "分拣", 待组包: "组包" }
function details(o: Row, base: number, store: string) {
  const paid = o.dbId ? o.work?.paidAt : base - (o.paid * 60000 + (o.queue === 5 ? 45 * 86400000 : 0))
  const ordered = o.dbId ? o.work?.ordered : paid! - 300000
  return {
    ordered,
    paid,
    number: "SO-" + (o.dbId ?? o.id),
    filters: {
      平台: "Mercado Livre",
      店铺: store,
      仓库: o.warehouse,
      渠道: o.work?.channel ?? (o.dbId ? missing : o.agency ? "网点" : "直送"),
      包裹类型: o.qty > 1 ? "单品多件" : "单品单件",
      打印状态: print(o),
      发票状态: invoice(o),
      标签: o.work?.tag || o.tag || "无标签",
    },
  }
}
const units = (rows: Row[]) => rows.reduce((s, o) => s + o.qty, 0)

export default function Shipping({ view }: { view: string }) {
  const api = useOperations()
  const { jobs, base, now } = useJobs()
  const all: Row[] = jobs
  const [filters, filter] = useState<Record<string, string>>({})
  const [search, find] = useState("")
  const [selected, select] = useState<string[]>([])
  const [preview, show] = useState<Row[]>([])
  const [template, set] = useState("热敏 100×150")
  const [records, history] = useState(false)
  const [busy, run] = useState(false)
  const [notice, tell] = useState("")
  const [retry, again] = useState<{ action: string; rows: Row[]; requestId: string }>()
  const [extra, more] = useState("")
  const [move, choose] = useState<Row>()
  const [wh, setWh] = useState("")
  const [tab, switchTab] = useState("")
  const queue = queuePaths.indexOf(view)
  const wave = ["waves", "packing", "auto"].includes(view)
  const get = (o: Row) => details(o, base, api?.store ?? "HLSBRASIL")
  const fields = (o: Row): Record<string, string> => get(o).filters
  if (!now) return <main className="desk">正在读取订单…</main>
  const cutoff = brt(now - 29 * 86400000).slice(0, 10)
  const scope = all.filter((o) => {
    const date = get(o).ordered
    if (view === "recent" || view === "archive")
      return date && (view === "recent" ? brt(date).slice(0, 10) >= cutoff : brt(date).slice(0, 10) < cutoff)
    if (view === "auto") return o.queue === 3
    if (wave) return o.queue === 2
    return view === "all" || o.queue === queue
  })
  const terms = search
    .toLowerCase()
    .split(/[,，]/)
    .map((t) => t.trim())
    .filter(Boolean)
  const matches = scope.filter(
    (o) =>
      Object.entries(filters).every(([k, v]) => !v || fields(o)[k] === v) &&
      (!terms.length ||
        terms.some((t) => [get(o).number, o.id, o.name, o.sku].join(" ").toLowerCase().includes(t))),
  )
  const rows = matches.filter((o) => !tab || invoice(o) === tab)
  const picked = rows.filter((o) => selected.includes(o.id))
  const keys = Object.keys(all.length ? fields(all[0]) : {})
  const buffers = scope.filter((o) => o.buffering)
  async function submit(
    action: string,
    items: Row[],
    warehouse = "",
    requestId = crypto.randomUUID() as string,
  ) {
    if (busy || !items.length) return
    again(undefined)
    if (!api) {
      tell("演示只读，请点击顶部「切换本地 API」登录 owner 后提交审批")
      return
    }
    run(true)
    const reason = warehouse
      ? await api.submit("order", items[0].dbId!, action, warehouse)
      : await api.propose("ops/shipping", {
          ids: items.map((o) => o.dbId),
          action,
          template,
          request_id: requestId,
        })
    if (reason && !warehouse) again({ action, rows: items, requestId })
    tell(reason || "已提交审批 · " + action + " " + items.length + " 单，批准后生效")
    if (!reason) select([])
    run(false)
  }
  function previewPrint(items: Row[]) {
    show(items)
    tell("")
    again(undefined)
  }
  const feedback = notice && (
    <div role="status" className={"row6 cap6 box6 " + (notice.startsWith("已提交") ? "green6" : "red6")}>
      {notice}
      {retry && (
        <button
          disabled={busy}
          className="link6"
          onClick={() => submit(retry.action, retry.rows, "", retry.requestId)}
        >
          重试
        </button>
      )}
      <Link
        className="link6 push6"
        href={notice.includes("授权") ? "/settings" : notice.includes("NCM") ? "/tax/pending" : "/approvals"}
      >
        {notice.includes("授权") ? "前往设置" : notice.includes("NCM") ? "税务待确认" : "审批中心"} →
      </Link>
    </div>
  )
  function button(action: string, items: Row[], label = action) {
    const unavailable =
      items.length === 1 &&
      ((action === "开票" && items[0].queue !== 1) ||
        (action === "推仓" && items[0].queue !== 7) ||
        (action === "搁置" && items[0].queue === 5))
    return (
      <button
        className="link6"
        disabled={busy || !items.length || unavailable}
        onClick={() => submit(action, items)}
      >
        {label}
      </button>
    )
  }
  const logs = all
    .flatMap((o) =>
      (o.steps ?? []).filter((s) => /打印|打单/.test(s.action)).map((s) => ({ ...s, id: o.id })),
    )
    .sort((a, b) => b.at.localeCompare(a.at))
  return (
    <main className="desk ship">
      <div className="title6">
        <h1>{titles["/orders/" + view]}</h1>
        <small>巴西时间 UTC−3 · 本地演示，不发送发票或面单</small>
        <button className="btn6 push6" onClick={() => history(true)}>
          打印记录
        </button>
        <button className="btn6" disabled={busy || !rows.length} onClick={() => submit("同步订单", rows)}>
          <RefreshCw size={13} />
          同步订单
        </button>
      </div>
      {["recent", "archive"].includes(view) && (
        <p className="mb-3">以巴西下单日 {cutoff} 为界，近 30 天含今天。无下单时间的订单请在全部订单查看。</p>
      )}
      <section className="box6">
        {queue === 1 && (
          <div className="tabs6">
            {["", ...tabs].map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => {
                  switchTab(t)
                  select([])
                }}
              >
                {t || "全部"}　{matches.filter((o) => !t || invoice(o) === t).length}
              </button>
            ))}
          </div>
        )}
        <div className="cap6 row6 flex-wrap">
          {keys.map((k) => (
            <select
              key={k}
              aria-label={k}
              value={filters[k] || ""}
              onChange={(e) => {
                filter({ ...filters, [k]: e.target.value })
                select([])
              }}
            >
              <option value="">{k}</option>
              {Array.from(new Set(all.map((o) => fields(o)[k]))).map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          ))}
          <select
            aria-label="筛选模板"
            value=""
            onChange={(e) => {
              filter(JSON.parse(e.target.value))
              select([])
              switchTab("")
            }}
          >
            <option disabled value="">
              筛选模板
            </option>
            <option value='{"打印状态":"未打印"}'>待打印</option>
            <option value='{"发票状态":"开票失败"}'>开票异常</option>
            <option value='{"标签":"Buffering"}'>平台限制</option>
          </select>
          <input
            type="search"
            className="w-80"
            aria-label="搜索订单"
            value={search}
            placeholder="订单号 / 平台订单号 / 收件人 / SKU（逗号分隔）"
            onChange={(e) => {
              find(e.target.value)
              select([])
            }}
          />
          <button
            className="link6"
            onClick={() => {
              filter({})
              find("")
              switchTab("")
              select([])
            }}
          >
            重置
          </button>
          <small className="push6">
            共 {rows.length} 单 · {units(rows)} 件
          </small>
        </div>
      </section>
      {!!buffers.length && (
        <div className="shipNotice">
          平台限制　Buffering 订单在允许发货日前不可开票 · {buffers[0].id} 请在 {brt(buffers[0].allowed)}{" "}
          后同步
        </div>
      )}
      {feedback}
      {wave &&
        Array.from(new Set(rows.map((o) => o.warehouse))).map((w) => {
          const group = rows.filter((o) => o.warehouse === w)
          return (
            <section key={w} className="box6 cap6">
              <h2>
                <Boxes size={16} />
                {w}
                <small>
                  {group.length} 单　{units(group)} 件
                </small>
              </h2>
              {Array.from(new Set(group.map((o) => o.work?.wave))).map((id) => {
                const list = group.filter((o) => o.work?.wave === id)
                const ready = list.filter(
                  (o) => !o.addressMissing && !o.short && o.mapped && !o.buffering && o.printed,
                )
                const chosen = selected.length ? ready.filter((o) => selected.includes(o.id)) : ready
                return (
                  <div className="waveRow" key={id || "open"}>
                    <div>
                      <b>{id || (view === "auto" ? "待自动打印" : "待生成波次")}</b>
                      <small>
                        {Array.from(new Set(list.map((o) => o.sku)))
                          .map((s) => s + " × " + units(list.filter((o) => o.sku === s)))
                          .join("　")}
                      </small>
                    </div>
                    <div>
                      拣货{" "}
                      {
                        list.filter((o) => ["待分拣", "待组包", "已组包"].includes(o.work?.progress || ""))
                          .length
                      }
                      /{list.length}　分拣{" "}
                      {list.filter((o) => ["待组包", "已组包"].includes(o.work?.progress || "")).length}/
                      {list.length}　组包 {list.filter((o) => o.work?.progress === "已组包").length}/
                      {list.length}　打印 {list.filter((o) => o.printed).length}/{list.length}
                    </div>
                    {view === "auto" ? (
                      <button className="btn6 blue6" onClick={() => previewPrint(list)}>
                        自动打单预览
                      </button>
                    ) : !id ? (
                      button("生成波次", chosen, "生成波次 (" + chosen.length + ")")
                    ) : (
                      Array.from(new Set(list.map((o) => o.work?.progress))).map((stage) =>
                        stage && nextStep[stage] ? (
                          <span key={stage}>
                            {button(
                              nextStep[stage],
                              list.filter((o) => o.work?.progress === stage),
                            )}
                          </span>
                        ) : (
                          <span key={stage}>已组包</span>
                        ),
                      )
                    )}
                  </div>
                )
              })}
            </section>
          )
        })}
      <section className="box6">
        <div className="row6 cap6">
          <span>已选 {picked.length}</span>
          <button
            className="btn6 blue6"
            disabled={!picked.length || busy}
            onClick={() => submit("开票", picked)}
          >
            批量开票
          </button>
          <button className="btn6" disabled={!picked.length} onClick={() => previewPrint(picked)}>
            <Printer size={14} />
            批量打印
          </button>
          <button
            disabled={!picked.length}
            className="btn6"
            onClick={() => more(extra === "bulk" ? "" : "bulk")}
          >
            更多操作 ▾
          </button>
          {extra === "bulk" &&
            ["推仓", "搁置", "恢复", "确认揽收"].map((a) => <span key={a}>{button(a, picked)}</span>)}
          <button disabled={!picked.length || busy} className="btn6" onClick={() => submit("发货", picked)}>
            批量发货
          </button>
          <small className="push6">整批校验 · 批准后执行</small>
        </div>
        <div className="scroll6">
          <table>
            <thead>
              <tr>
                <th>
                  <input
                    aria-label="全选订单"
                    type="checkbox"
                    checked={!!rows.length && picked.length === rows.length}
                    onChange={(e) => select(e.target.checked ? rows.map((o) => o.id) : [])}
                  />
                </th>
                {[
                  "商品 / 规格",
                  "订单金额",
                  "收件人",
                  "平台订单号 / 时间",
                  "物流 / 仓库",
                  "状态 / 时限",
                  "操作",
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const p = product(o.sku),
                  info = get(o),
                  action = invoiceAction[invoice(o)] || "开票"
                return (
                  <tr key={o.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selected.includes(o.id)}
                        aria-label={o.id}
                        onChange={(e) =>
                          select(e.target.checked ? [...selected, o.id] : selected.filter((n) => n !== o.id))
                        }
                      />
                    </td>
                    <td>
                      <div className="row6">
                        {p && (
                          <Image
                            unoptimized
                            src={"/products/" + p.photo + ".jpg"}
                            width={38}
                            height={38}
                            alt=""
                          />
                        )}
                        <div>
                          {o.sku}
                          <small>
                            {o.variant} × {o.qty}
                          </small>
                          <small>{info.number}</small>
                        </div>
                      </div>
                    </td>
                    <td>R$ {(o.price * o.qty).toFixed(2)}</td>
                    <td>
                      {o.name}
                      <small>{o.city}</small>
                    </td>
                    <td>
                      <Link className="link6" href={"/orders?order=" + o.id}>
                        {o.id}
                      </Link>
                      <small>下单 {info.ordered ? brt(info.ordered) : missing}</small>
                      <small>付款 {info.paid ? brt(info.paid) : missing}</small>
                    </td>
                    <td>
                      {o.logistics}
                      <small>{o.warehouse}</small>
                      <small>{o.work?.progress || o.task}</small>
                    </td>
                    <td>
                      <span className="pill6">{queueNames[o.queue]}</span>
                      <small>
                        {invoice(o)} · {print(o)}
                      </small>
                      {o.reason && (
                        <small className="red6 shipReason" title={o.reason}>
                          {o.reason}
                        </small>
                      )}
                      {![5, 6].includes(o.queue) && (
                        <span className={o.minutes <= 120 ? "red6" : "dim6"}>{remaining(o)}</span>
                      )}
                    </td>
                    <td>
                      <div className="row6">
                        {o.queue === 0 ? (
                          <button
                            className="link6"
                            onClick={() => {
                              choose(o)
                              setWh(o.warehouse)
                            }}
                          >
                            分仓
                          </button>
                        ) : (
                          button(action, [o])
                        )}
                        <button className="link6" onClick={() => previewPrint([o])}>
                          打印
                        </button>
                        {button("推仓", [o], "3PL")}
                      </div>
                      <button className="link6" onClick={() => more(extra === o.id ? "" : o.id)}>
                        更多 ▾
                      </button>
                      {extra === o.id && (
                        <div className="grid gap-1">
                          {o.queue === 1 && invoice(o) === "开票中" && button("模拟开票失败", [o])}
                          {invoice(o) === "上传中" && button("模拟上传失败", [o])}
                          {button(
                            o.queue === 6
                              ? "恢复"
                              : o.queue === 4
                                ? "确认揽收"
                                : o.queue === 2
                                  ? "发货"
                                  : "搁置",
                            [o],
                          )}
                          <Link href={"/aftersales?order=" + o.id}>查看售后</Link>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!rows.length && <p className="empty6">暂无匹配订单，请检查筛选条件或上一处理步骤。</p>}
      </section>
      {move && (
        <Drawer title="选择仓库" close={() => choose(undefined)}>
          <div className="cap6 row6">
            <select value={wh} onChange={(e) => setWh(e.target.value)}>
              {Array.from(new Set(all.map((o) => o.warehouse))).map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
            <button
              className="btn6 blue6"
              onClick={() => {
                choose(undefined)
                void submit("分仓", [move], wh)
              }}
            >
              提交分仓审批
            </button>
          </div>
        </Drawer>
      )}
      {records && (
        <Drawer title="打印记录" close={() => history(false)}>
          {logs.length ? (
            logs.map((l, i) => (
              <div key={i} className="cap6 border-b">
                {l.id} · {l.action}
                <small>
                  {l.at}　{l.failed ? "失败" : "已打印"}
                </small>
              </div>
            ))
          ) : (
            <p className="empty6">暂无本地打印记录</p>
          )}
        </Drawer>
      )}
      {!!preview.length && (
        <Drawer title={"打印预览 · " + preview.length + " 单"} close={() => show([])}>
          <div className="cap6 row6">
            <select aria-label="标签模板" value={template} onChange={(e) => set(e.target.value)}>
              <option>热敏 100×150</option>
              <option>A4</option>
            </select>
            {[view === "auto" ? "自动打单" : "打印", "模拟打印失败"].map((a) => (
              <button
                className="btn6"
                key={a}
                onClick={() => {
                  show([])
                  void submit(a, preview)
                }}
              >
                {a === "模拟打印失败" ? a : "提交打印审批"}
              </button>
            ))}
          </div>
          {preview.map((o) => (
            <div key={o.id} className={"shippingLabel " + (template === "A4" ? "a4Label" : "")}>
              <strong>BR　·　{template}</strong>
              <hr />
              {o.logistics}　{o.warehouse}
              <h2>{o.city}</h2>
              {o.name}
              <hr />
              {o.sku}　{o.variant}　× {o.qty}
              <p>{o.id}</p>
              <b>演示样例 · 非有效面单</b>
            </div>
          ))}
        </Drawer>
      )}
    </main>
  )
}
