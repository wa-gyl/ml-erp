"use client"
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

export default function Approvals() {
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
