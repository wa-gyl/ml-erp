"use client"
import { useOperations } from "@/components/local-operations"
import { Suspense, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import { ChevronRight, FileText, Printer, Truck, Download } from "lucide-react"
import { RuleNote } from "@/components/rule-note"
import { orderConclusion, urgentMinutes } from "@/lib/insights/rules"
import { Job, useJobs, active, remaining, risks } from "@/lib/risk"
import { brt, hint } from "@/lib/demo"
import { queues } from "@/lib/bi-nav"
import { Order, queueNames, queuePaths } from "@/lib/operations"
import { stock as demoStock } from "@/lib/stock-health"
import { authorized, names, pathFor, Key } from "@/lib/integrations"
import { advance, nextAction, next, block, stages } from "@/lib/fulfillment"
import { product } from "@/lib/adapter"
import { Drawer } from "@/components/panel"
import { Modal } from "@/components/ops"
import support from "@/mocks/support.json"
import "./orders.css"

type Result = { id: string; reason: string; key?: Key }
const status = (j: Job) =>
  j.buffering ? "Buffering" : j.failure === "开票失败" ? j.failure : j.invoiced ? "已开票" : "未开票"
const label = (j: Job) => (j.printed ? "已打印" : j.label ? "已取面单" : "待取面单")
const batch = ["开票", "打单", "发货"]
function Orders() {
  const api = useOperations()
  const stock = api?.stock ?? demoStock
  const path = usePathname(),
    params = useSearchParams()
  const queue = queuePaths.indexOf(path.split("/")[2] || "")
  const mode = params.get("risk") || ""
  const risk = risks.indexOf(mode)

  const focus = queue < 0 && !mode && !params.has("order")
  const { jobs, counts, changes, save, base, now } = useJobs()
  const [search, query] = useState(params.get("order") || ""),
    [selection, select] = useState<string[]>([])
  const [selected, show] = useState(""),
    [move, choose] = useState(""),
    [address, edit] = useState("")
  const [busy, run] = useState(false),
    [results, report] = useState<Result[]>([]),
    [last, setLast] = useState("")
  const [template, setTemplate] = useState("")
  const [warehouse, filter] = useState("")
  const picked = jobs.find((j) => j.id === selected)
  const moving = jobs.find((j) => j.id === move)
  const ids = search
    .trim()
    .toLowerCase()
    .split(/[,，]/)
    .map((v) => v.trim())
    .filter(Boolean)
  const rows = jobs.filter(
    (j) =>
      (queue === -1 ? active(j) : j.queue === queue) &&
      (mode === "urgent"
        ? j.urgent
        : mode === "blocked"
          ? !!j.reason
          : risk >= 0
            ? j.flags[risk]
            : !focus || search || template || warehouse || j.urgent || !!j.reason) &&
      (!warehouse || j.warehouse === warehouse) &&
      (!template ||
        (template === "有卡点" ? !!j.reason : template === "未开票" ? !j.invoiced : !j.printed)) &&
      (!ids.length || ids.some((id) => [j.id, j.name, j.sku].join(" ").toLowerCase().includes(id))),
  )
  const checked = rows.filter((x) => selection.includes(x.id))
  const failed = results.filter((x) => x.reason)
  const group =
    queue >= 0
      ? queueNames[queue]
      : mode === "urgent"
        ? "即将超时 / 已超时"
        : mode === "blocked"
          ? "异常卡点"
          : focus
            ? "优先处理"
            : "全部待履约"
  const current = queue < 0 ? rows[0]?.queue : queue
  const patch = (j: Job, change: Partial<Order>, action: string) => ({
    ...changes[j.id],
    ...change,
    steps: [...(j.steps || []), { action, at: brt(Date.now()), failed: false }],
  })
  async function perform(action: string, items: Job[], retry = false, value = "") {
    if (busy || !items.length) return
    if (!window.confirm(api ? "提交 " + items.length + " 单" + action + "审批？批准后仅在本地生效。" : "确认对 " + items.length + " 单" + (retry ? "重试" : "执行") + action + "？" + hint))
      return
    run(true)
    const key =
      action === "开票"
        ? "invoice"
        : action === "取面单" || action === "打单"
          ? "ml"
          : action === "推仓"
            ? "warehouse"
            : undefined
    if (api) {
      const result: Result[] = []
      for (const j of items) {
        const id = api.jobs.find(x => x.id === j.id)!.dbId
        const reason = await api.submit("order", id, action, value, retry)
        result.push({id:j.id, reason, key:reason.includes("授权") ? key : undefined})
      }
      setLast(action)
      report(result)
      select([])
      run(false)
      return
    }
    const permitted = !key || (await authorized(key).catch(() => false))
    const updated = { ...changes }
    const result: Result[] = []
    for (const j of items) {
      const reason = block(j, action, retry)
      if (reason) result.push({ id: j.id, reason })
      else if (key && !permitted)
        result.push({ id: j.id, reason: "请先在设置里完成 " + names[key] + " 授权", key })
      else {
        updated[j.id] = patch(j, { ...advance(j, action), failure: "" }, action)
        result.push({ id: j.id, reason: "" })
      }
    }
    for (const r of result.filter((x) => x.reason)) {
      const j = items.find((x) => x.id === r.id)!
      updated[j.id] = {
        ...changes[j.id],
        steps: [...(j.steps || []), { at: brt(Date.now()), action: action + " · " + r.reason, failed: true }],
      }
    }
    save(updated)
    setLast(action)
    report(result)
    select([])
    run(false)
  }
  function remedy(j: Job) {
    const { button } = j
    if (button === "去配对")
      return (
        <Link className="link6" href="/pricing/mapping">
          {button}
        </Link>
      )
    function handle() {
      switch (button) {
        case "等待放行":
          return show(j.id)
        case "补地址":
          return edit(j.id)
        case "改仓":
        case "分仓":
          return choose(j.id)
        default:
          return perform(api && button !== "重试" ? button : nextAction(j), [j], button === "重试")
      }
    }
    return (
      <button className="link6" disabled={busy} onClick={handle}>
        {button}
      </button>
    )
  }
  if (!base) return <div className="p-6">正在核对订单…</div>
  return (
    <main className="desk orders6">
      <div className="title6">
        <h1>订单履约</h1>
        <small>巴西时间 UTC−3 · {(api?.urgentMinutes ?? urgentMinutes) / 60} 小时内到期视为紧急</small>
        <Link className="link6 push6" href={focus ? "/orders?risk=all" : "/orders"}>
          {focus ? "查看全部待履约" : "返回优先处理"}
        </Link>
      </div>
      <RuleNote text={orderConclusion(rows)} items={rows.flatMap((j) => j.findings)} />
      <div className="risk6">
        {(
          [
            [risks[0], "今天要发", counts[0]],
            ["urgent", "即将超时 / 已超时", counts[1] + counts[2]],
            ["blocked", "异常卡点", jobs.filter((j) => active(j) && j.reason).length],
          ] as const
        ).map(([key, title, count]) => (
          <Link key={key} aria-current={mode === key} href={mode === key ? "/orders" : "/orders?risk=" + key}>
            {title}
            <strong>{count}</strong>
          </Link>
        ))}
      </div>
      <details className="box6">
        <summary>
          {current === undefined
            ? "履约流程"
            : (queue < 0 ? "首单 · " : "") +
              queueNames[current] +
              " → " +
              (rows[0] ? rows[0].button : next[current])}
          　·　展开七步流程
        </summary>
        <div className="flow6">
          {" "}
          {stages.map((q, i) => (
            <Link key={q} href={queues[q][1]} aria-current={queue === q}>
              <span>{i + 1}</span>
              <div>
                {queueNames[q]} · {jobs.filter((j) => j.queue === q).length}
                <small>下一步 · {next[q]}</small>
              </div>
              {i < 6 && <ChevronRight size={13} />}
            </Link>
          ))}
        </div>
      </details>
      <section className="box6">
        <div className="row6 cap6">
          <h2>{risk >= 0 ? risks[risk] : group}</h2>

          <input
            type="search"
            className="push6"
            aria-label="搜索订单"
            value={search}
            onChange={(e) => query(e.target.value)}
            placeholder="订单号（逗号分隔）、SKU、买家"
          />
          <select aria-label="仓库" value={warehouse} onChange={(e) => filter(e.target.value)}>
            <option value="">全部仓库</option>
            {Array.from(new Set(stock.map((x) => x.warehouse))).map((w) => (
              <option key={w}>{w}</option>
            ))}
          </select>
          <select aria-label="筛选模板" value={template} onChange={(e) => setTemplate(e.target.value)}>
            <option value="">筛选模板</option>
            {["有卡点", "未开票", "未打印"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        {(checked.length > 0 || busy) && (
          <div className="row6 bulk6">
            <span>已选 {checked.length} 单</span>
            {batch.map((a, i) => {
              const Icon = [FileText, Printer, Truck][i]
              return (
                <button
                  className="btn6"
                  key={a}
                  disabled={busy || !checked.length}
                  onClick={() => perform(a, checked)}
                >
                  <Icon size={14} />
                  批量{a}
                </button>
              )
            })}
            <small className="push6">按截止时间升序 · 逐单校验库存、配对、地址及授权</small>
          </div>
        )}
        {!!results.length && (
          <div className="result6" role="status">
            <div className="row6">
              <b>{last}结果</b>
              {api ? <Link className="link6" href="/approvals">已提交审批 {results.length - failed.length} 单 →</Link> : !failed.length && <small>已完成</small>}
              {failed.length > 0 && <b className="red6">失败 {failed.length}</b>}
              {failed.length > 0 && (
                <button
                  className="link6"
                  disabled={busy}
                  onClick={() =>
                    perform(
                      last,
                      jobs.filter((j) => failed.some((f) => f.id === j.id)),
                      true,
                    )
                  }
                >
                  重试失败项
                </button>
              )}
              <button className="push6 link6" onClick={() => report([])}>
                收起
              </button>
            </div>
            {failed.map((r) => {
              const j = jobs.find((x) => x.id === r.id)!
              return (
                <div key={r.id} className="row6">
                  {r.id}　{r.reason}
                  {r.key ? (
                    <Link className="link6" href={pathFor(r.key)}>
                      前往设置 →
                    </Link>
                  ) : (
                    r.reason && (
                      <>
                        <button className="link6" onClick={() => perform(last, [j], true)}>
                          重新校验
                        </button>
                        {j.reason && !j.failure && remedy(j)}
                      </>
                    )
                  )}
                </div>
              )
            })}
          </div>
        )}
        <div className="scroll6">
          <table className="jobTable">
            <thead>
              <tr>
                <th>
                  <input
                    aria-label="全选订单"
                    type="checkbox"
                    checked={!!rows.length && checked.length === rows.length}
                    onChange={(e) => select(e.target.checked ? rows.map((j) => j.id) : [])}
                  />
                </th>
                {["订单号", "商品 · SKU", "剩余时间", "卡点", "下一步"].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((j) => (
                <tr key={j.id}>
                  <td>
                    <input
                      aria-label={j.id}
                      type="checkbox"
                      checked={selection.includes(j.id)}
                      onChange={(e) =>
                        select(
                          e.target.checked ? [...selection, j.id] : selection.filter((id) => id !== j.id),
                        )
                      }
                    />
                  </td>
                  <td>
                    <button className="link6" onClick={() => show(j.id)}>
                      {j.id}
                    </button>
                  </td>
                  <td>
                    {api ? api.jobs.find(x => x.id === j.id)?.itemName : product(j.sku).name}
                    <small>
                      {j.sku} × {j.qty}
                    </small>
                  </td>
                  <td className={active(j) && j.urgent ? (j.minutes <= 0 ? "red6" : "orange6") : "dim6"}>
                    {active(j) ? remaining(j) : queueNames[j.queue]}
                  </td>
                  <td className={active(j) && j.reason ? "red6" : "dim6"}>
                    {active(j) && j.reason ? (j.failure === "推仓失败" ? "推仓失败" : j.reason) : "—"}
                  </td>
                  <td>
                    {" "}
                    {active(j) && remedy(j)}
                    {j.queue === 6 && (
                      <button
                        className="link6"
                        onClick={() =>
                          api ? perform("恢复待分配", [j]) : window.confirm("确认恢复待分配？" + hint) &&
                          save({ ...changes, [j.id]: patch(j, { queue: 0 }, "恢复待分配") })
                        }
                      >
                        恢复
                      </button>
                    )}{" "}
                    {j.queue === 5 && (
                      <button className="link6" onClick={() => show(j.id)}>
                        详情
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <div className="empty6">
            暂无订单 ·{" "}
            {search || template || warehouse
              ? "没有匹配当前条件的订单，请调整筛选"
              : risk >= 0
                ? "当前没有命中该风险的订单"
                : "该节点已处理完毕或上一步尚未完成"}
          </div>
        )}
      </section>
      {moving && (
        <Modal title="选择仓库 · 核对库存" close={() => choose("")}>
          <div className="formBody">
            {stock
              .filter((x) => x.sku === moving.sku)
              .map((x) => (
                <div className="row6" key={x.warehouse}>
                  {x.warehouse} · 可用 {x.available} / 需 {moving.qty}
                  <button
                    className="btn6 blue6 push6"
                    disabled={x.available < moving.qty}
                    onClick={() => {
                      if (api) {
                        choose("")
                        return void perform("分仓", [moving], false, x.warehouse)
                      }
                      save({
                        ...changes,
                        [moving.id]: patch(
                          moving,
                          {
                            queue: 7,
                            warehouse: x.warehouse,
                            task: "WH-" + moving.id.slice(-8),
                            failure: "",
                            pushed: false,
                            printed: false,
                            label: false,
                          },
                          "分仓",
                        ),
                      })
                      choose("")
                      report([])
                    }}
                  >
                    确认分仓
                  </button>
                </div>
              ))}
            <Link className="link6" href="/inventory/overview?risk=low">
              查看缺货与补货需求 →
            </Link>
          </div>
        </Modal>
      )}
      {address && (
        <Modal title="补充收件地址" close={() => edit("")}>
          <form
            className="formBody"
            onSubmit={(e) => {
              e.preventDefault()
              const line = String(new FormData(e.currentTarget).get("line")).trim()
              if (!line) return
              const j = jobs.find((x) => x.id === address)!
              if (api) { edit(""); return void perform("补地址", [j], false, line) }
              save({ ...changes, [address]: patch(j, { addressMissing: false, street: line }, "补地址") })
              edit("")
              report([])
            }}
          >
            <input required name="line" placeholder="模拟街道、门牌号" />
            <button className="btn6 blue6">保存地址</button>
          </form>
        </Modal>
      )}
      {picked && (
        <OrderDrawer
          job={picked}
          close={() => show("")}
          move={() => {
            show("")
            choose(picked.id)
          }}
          hold={() => {
            if (api) { show(""); return void perform("搁置", [picked]) }
            if (!window.confirm("确认搁置该订单？" + hint)) return
            save({ ...changes, [picked.id]: patch(picked, { queue: 6 }, "搁置") })
            show("")
          }}
        />
      )}
    </main>
  )
}
function OrderDrawer({
  job: j,
  close,
  move,
  hold,
}: {
  job: Job
  close: () => void
  move: () => void
  hold: () => void
}) {
  const api = useOperations()
  const record = api?.jobs.find(x => x.id === j.id)
  const ticket = api ? record?.ticket : support.cases.find((t) => t.id === j.id)
  const item = record ? {name:record.itemName, photo:null} : product(j.sku)
  const file =
    "模拟 NF-e · 非有效发票\n订单 " +
    j.id +
    "\n" +
    j.sku +
    " x " +
    j.qty +
    "\nBRL " +
    (j.qty * j.price).toFixed(2)
  return (
    <Drawer title={"订单详情 · " + j.id} close={close}>
      <div className="sheetBody">
        <div className="row6">
          {item.photo != null && <Image src={"/products/" + item.photo + ".jpg"} alt={item.name} width={48} height={48} />}
          <div>
            <b>{item.name}</b>
            <small>
              {j.sku} · {j.variant} × {j.qty}
            </small>
          </div>
          <b className="push6">R$ {(j.price * j.qty).toFixed(2)}</b>
        </div>
        <div className="notice6">
          <b>{active(j) ? remaining(j) : queueNames[j.queue]}</b>　截止 {brt(j.deadlineAt)} BRT
          <br />
          {active(j) && j.reason ? "卡点 · " + j.reason : ""}
          {j.findings.length > 0 && <small>规则 · {j.findings.map((f) => f.message).join(" / ")}</small>}
          {j.buffering && <p>平台允许发货时间 {brt(j.allowed)}，今日只能等待。</p>}
        </div>
        <h2>物流节点 · {j.logistics}</h2>
        <div>
          {j.name}　{j.city}　{j.addressMissing ? "地址待补齐" : j.street}
        </div>
        <div>
          预计送达　{j.eta || "接口未接入"}　·　{(ticket && "shipping" in ticket && String(ticket.shipping)) || queueNames[j.queue]}
        </div>
        <div>
          分仓结果　{j.queue === 0 ? "未分配" : j.warehouse}　{j.task}　库存 {j.available} / {j.qty}
        </div>
        <div className="flow6 row6">
          {stages.map((q, i) => (
            <span className={stages.indexOf(j.queue) >= i ? "pill6" : "dim6"} key={q}>
              {queueNames[q]}
            </span>
          ))}
        </div>
        {j.steps?.map((x, i) => (
          <div key={i}>
            {x.at}　{x.action} · {x.failed ? "失败" : "完成"}
          </div>
        ))}
        <div className="row6">
          <h2>NF-e · {status(j)}</h2>
          {j.invoiced && (
            <a
              className="link6"
              download={"NF-e-mock-" + j.id + ".txt"}
              href={"data:text/plain;charset=utf-8," + encodeURIComponent(file)}
            >
              <Download size={14} className="inline" /> 下载模拟发票
            </a>
          )}
          <span className="push6">{label(j)}</span>
        </div>
        <h2>关联售后</h2>
        <Link className="link6" href={"/aftersales?order=" + j.id}>
          {ticket ? ticket.type + " · " + ticket.request : "查看此订单的售后工单"} →
        </Link>
        {active(j) && (
          <div className="row6">
            <button className="btn6" onClick={move}>
              改仓
            </button>
            <button className="btn6" onClick={hold}>
              搁置
            </button>
            <small>{api ? "批准后在本地生效" : hint}</small>
          </div>
        )}
      </div>
    </Drawer>
  )
}
export default function OrdersPage() {
  return (
    <Suspense fallback={null}>
      <Orders />
    </Suspense>
  )
}
