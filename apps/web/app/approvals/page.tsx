"use client"
import { useOperations } from "@/components/local-operations"
import { brt } from "@/lib/demo"
import { queueNames } from "@/lib/operations"
import { useEffect, useState } from "react"
import { ArrowRight, Check, History, ClipboardCheck, TrendingUp, TrendingDown, X } from "lucide-react"
import { Audit, decide, historyLog, readMock } from "@/lib/adapter"
import { quote } from "@/lib/pricing"
import { Empty, Page } from "@/components/panel"
import ProductInfo from "@/components/product"

const proposals = readMock("approvals").map((a) => {
  const product = readMock("products").find((p) => p.sku === a.sku)!
  return { ...a, product, price: quote(product).price }
})

function DemoApprovals() {
  const [log, update] = useState<Audit[]>([])
  const [history, show] = useState(false)
  const [note, setNote] = useState("")
  useEffect(() => {
    const load = () => update(historyLog())
    load()
    window.addEventListener("storage", load)
    return () => window.removeEventListener("storage", load)
  }, [])
  const pending = proposals.filter((a) => !log.some((r) => r.sku === a.sku))
  const visible = history ? log.map((r) => proposals.find((a) => a.sku === r.sku)!) : pending
  function act(a: (typeof proposals)[number], decision: Audit["decision"]) {
    const { sku, old, price } = a
    const records = decide({ sku, old, price, decision, time: new Date().toISOString(), actor: "owner" })
    update(records)
    setNote(sku + " 已" + decision + "，已写入模拟审计日志")
  }
  return (
    <Page title="审批中心">
      <section className="tabs">
        <button aria-pressed={!history} onClick={() => show(false)}>
          <ClipboardCheck size={17} />
          待审批<em>{pending.length}</em>
        </button>
        <button aria-pressed={history} onClick={() => show(true)}>
          <History size={17} />
          审批记录
        </button>
        <small role="status">{note || "模拟审批 · 不会修改平台价格"}</small>
      </section>
      {visible.map((a) => {
        const change = (a.price - a.old) * a.units
        const Icon = change >= 0 ? TrendingUp : TrendingDown
        const record = log.find((r) => r.sku === a.sku)
        return (
          <article key={a.sku} className="panel approval">
            <div className="proposalTop">
              <ProductInfo product={a.product} />
              <span className="badge amber">调价申请</span>
              <span className="muted ml-auto">
                {record
                  ? new Date(record.time).toLocaleString("zh-CN") + " · " + record.actor
                  : "今日 " + a.time + " 提交"}
              </span>
            </div>
            <div className="proposalBottom">
              <div className="diff">
                <div>
                  <small>原价</small>
                  <b>R$ {a.old.toFixed(2)}</b>
                </div>
                <ArrowRight size={20} />
                <div>
                  <small>新价</small>
                  <b>R$ {a.price.toFixed(2)}</b>
                </div>
              </div>
              <div className="impact" title={"按预计销量 " + a.units + " 件计算"}>
                <small>预计 GMV 变化</small>
                <b className={change < 0 ? "loss" : ""}>
                  <Icon size={17} />
                  {change >= 0 ? "+" : "−"}R$ {Math.abs(change).toFixed(2)}
                </b>
              </div>
              <div className="buttons">
                {record ? (
                  <span className={"badge " + (record.decision === "批准" ? "" : "amber")}>
                    已{record.decision}
                  </span>
                ) : (
                  <>
                    <button className="outlineBtn" onClick={() => act(a, "拒绝")}>
                      <X size={16} />
                      拒绝
                    </button>
                    <button className="primary" onClick={() => act(a, "批准")}>
                      <Check size={16} />
                      批准
                    </button>
                  </>
                )}
              </div>
            </div>
            <p className="reason">
              {a.reason} · 按预计销量 {a.units} 件试算
            </p>
          </article>
        )
      })}
      {!visible.length && <Empty label={history ? "暂无审批记录" : "暂无待审批申请"} />}
    </Page>
  )
}

const fields: Record<string,string> = {
  ncm:"NCM",ncm_review:"税务复核",wms_sku:"仓库 SKU",item:"平台链接",variant:"变体",
  book:"账本",day:"登记日期",amount:"金额 BRL",category:"分类",number:"采购单号",warehouse:"仓库",
  supplier:"供应商",sku_count:"SKU 数",received:"入库件数",status:"连接状态",operation:"操作",simulation:"模拟结果",
  client_secret:"密钥后四位",app_secret:"密钥后四位",api_token:"令牌后四位",app_id:"应用编号",
  sku_code:"SKU",purchase_cny:"采购价 CNY",weight_kg:"重量 kg",package_cm:"包装 cm",carton_cm:"外箱 cm",units:"装箱数",usd_per_cbm:"海运 USD/m³",note:"备注",source:"同步来源",quantity:"平台库存",
  purchase:"采购", inbound:"头程", commission:"佣金", last_mile:"尾程", packing:"打包", return_loss:"退款退货损失", net_profit:"净损益", reviews:"新增评价",
  target_metric:"目标指标", target_value:"目标值", exhausted_early:"日终前耗尽预算", strategy:"打法", started:"阶段开始日", target_roas:"目标 ROAS", loss_limit:"亏损上限 R$",
  watch_days:"观察期天数", goal_orders:"目标单量", goal_reviews:"目标评价", ctr_floor:"CTR 止损线 %", cvr_floor:"CVR 止损线 %",
  queue:"履约步骤", warehouse_id:"仓库编号", label_status:"面单", invoice_status:"发票", failure:"异常",
  address_missing:"地址缺失", street:"街道", task:"推仓任务", paused:"暂停", bid:"竞价 R$", budget:"预算 R$",
  name:"标题", restock:"补货量", price:"售价 R$", photo:"主图", available:"可用库存", transit:"在途", state:"状态",
}
function display(key: string, value: unknown):string {
  if (value == null || value === "") return "无"
  if (typeof value === "object") {
    const labels:Record<string,string> = {...fields,shipping_work:"发货",progress:"进度",wave:"波次",template:"模板",prints:"打印次数",sync:"同步次数"}
    return Object.entries(value).filter(([k])=>!["ordered","paidAt","tag","channel","sku_id"].includes(k))
      .map(([k,v])=> (labels[k]??k)+" "+display(k,v)).join(" · ")
  }
  if (key === "book") return ({purchase:"采购",profit:"利润",full:"FULL仓费用"} as Record<string,string>)[String(value)]
  if (key === "queue") return queueNames[Number(value)]
  if (key === "price") return (Number(value) / 100).toFixed(2)
  if (typeof value === "boolean") return value ? "是" : "否"
  return String(value)
}
function flatten(row: Record<string,unknown>) {
  const { targeting, carton, ...rest } = row
  return {...rest, ...(carton as Record<string,unknown>), ...(targeting as Record<string,unknown>)}
}

export default function Approvals() {
  const api = useOperations()
  const [error, warn] = useState("")
  const [busy, set] = useState(false)
  if (!api) return <DemoApprovals />
  async function decide(id: number, approve: boolean) {
    if (!api || busy || !window.confirm("确认" + (approve ? "批准" : "拒绝") + "审批单 #" + id + "？")) return
    set(true)
    warn(await api.decide(id, approve))
    set(false)
  }
  const status = {pending:"待审批", approved:"已批准", rejected:"已拒绝"}
  return <main className="desk">
    <div className="title6"><h1>审批中心</h1><small>真实授权批准后仍需在美客多官网确认，其他操作仅本地生效</small></div>
    {error && <p className="red6" role="alert">{error}</p>}
    {!api.approvals.length && <p className="cap6">暂无审批记录</p>}
    {api.approvals.map(a => {
      const before = flatten(a.before), after = flatten(a.after)
      return <section id={"approval-"+a.id} className="box6 cap6" key={a.id}>
        <div className="row6">
          <small>#{a.id}</small><b>{a.subject} · {a.action}</b>
          <span className="pill6">{a.execution_error ? "已批准 · 执行失败" : status[a.status]}</span>
          <small>{a.requested_by} 提交于 {brt(Date.parse(a.created_at))}</small>
          {a.status === "pending" ? <div className="push6 row6">
            <button className="btn6 blue6" disabled={busy} onClick={() => decide(a.id,true)}>批准</button>
            <button className="btn6" disabled={busy} onClick={() => decide(a.id,false)}>拒绝</button>
          </div> : <small className="push6">{a.decided_by} 处理于 {brt(Date.parse(a.decided_at))}</small>}
        </div>
        {a.action === "美客多真实授权" && a.status === "approved" && <a className="link6" href="/settings/authorization">返回店铺授权</a>}
        {a.execution_error && <p className="red6">{a.execution_error}</p>}
        {Object.keys(after).filter(k => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null)).map(k =>
          <p className="cap6" key={k}>{fields[k] ?? k}　{display(k,before[k])} → <b>{display(k,after[k])}</b></p>)}
      </section>
    })}
  </main>
}
