import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Store, ShieldCheck, ArrowRight, X, CircleCheck, Clock3 } from "lucide-react"
import type { Setting } from "@/lib/integrations"
import { useOperations } from "@/components/local-operations"

function brazil(value?: string | null) {
  return value ? new Date(value).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }) : "—"
}

export default function Authorization({ row }: { row?: Setting }) {
  const api = useOperations()
  const modal = useRef<HTMLDialogElement>(null)
  const [now, tick] = useState(Date.now)
  const [preview, show] = useState(false)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState("")
  const [requestId] = useState(() => crypto.randomUUID())
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 10000)
    return () => clearInterval(timer)
  }, [])
  const store = api?.store ?? "HLSBRASIL"
  const expires = row?.values.expires_at
  const expired = !!expires && Date.parse(expires) <= now
  const active = !!expires && !expired && row?.status === "authorized"
  const pending = sent || api?.approvals.some((a) => a.status === "pending" && a.action === "OAuth 授权")
  const status = expired ? "已过期" : row?.status === "error" ? "连接异常" : active ? "已授权" : "未授权"
  const configured = !!row?.values.app_id
  const action = expires ? "重新授权" : "授权店铺"
  async function confirm() {
    if (!api) {
      show(true)
      return
    }
    if (busy || pending || !configured) return
    setBusy(true)
    const message = await api.propose("settings/integrations/ml/oauth", {}, "POST", requestId)
    setBusy(false)
    if (message) {
      warn(message)
      return
    }
    setSent(true)
    modal.current?.close()
  }
  return (
    <div className="mlAuth">
      <section className="panel">
        <header>
          <h1>店铺授权</h1>
          <span>Mercado Livre · 巴西站</span>
          <Link className="ml-auto" href="/settings">
            应用配置
          </Link>
        </header>
        <div className="mlNotice">
          <ShieldCheck size={17} />
          {api
            ? "本地模拟授权，审批通过后生效。不会连接美客多。"
            : "演示模式仅预览授权流程，不需要输入账号或密码。"}
        </div>
        <div className="mlStores">
          <div>店铺</div>
          <div>站点</div>
          <div>授权状态</div>
          <div>授权到期时间</div>
          <div>操作</div>
          <strong>
            <Store size={18} />
            {store}
          </strong>
          <span>巴西 · MLB</span>
          <div>
            <span
              className={
                "connection " + (active ? "authorized" : status === "未授权" ? "unconfigured" : "error")
              }
            >
              {status}
            </span>
          </div>
          <span>{brazil(expires)}</span>
          {pending ? (
            <Link href="/approvals">待审批 · 去查看</Link>
          ) : (
            <button
              className="btn6 blue6"
              onClick={() => {
                show(false)
                warn("")
                modal.current?.showModal()
              }}
            >
              {api ? action : "预览授权"}
              <ArrowRight size={14} />
            </button>
          )}
        </div>
        <div className="mlTime">
          <Clock3 size={14} />
          巴西时间 UTC-3　 最近刷新　{brazil(row?.values.refreshed_at)}　　 最后验证　
          {brazil(row?.last_checked_at)}
        </div>
      </section>
      <section className="panel">
        <header>
          <h2>授权流程</h2>
        </header>
        <ol>
          {[
            ["配置应用", "在店铺与平台中保存应用配置，等待批准。"],
            ["确认店铺", "核对巴西站店铺名称，提交授权申请。"],
            ["审批生效", "在审批中心单独批准，返回查看有效期。"],
          ].map(([label, body], i) => (
            <li key={label}>
              <b>{i + 1}</b>
              <div>
                <strong>{label}</strong>
                <p>{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <dialog ref={modal} aria-label="美客多店铺授权">
        <header>
          <h2>美客多店铺授权</h2>
          <button className="ml-auto" aria-label="关闭" onClick={() => modal.current?.close()}>
            <X size={18} />
          </button>
        </header>
        <div className="mlConfirm">
          <strong>
            <Store size={18} /> {store} · 巴西站
          </strong>
          {preview ? (
            <p role="status">
              <CircleCheck size={17} />
              预览完成。正式提交后需在审批中心批准，本次未改变授权状态。
            </p>
          ) : (
            <p>
              {!api
                ? "本次只演示确认步骤，不会跳转到美客多或保存授权。"
                : !configured
                  ? "请先保存应用配置，并在审批中心批准配置。"
                  : "确认后会生成一张独立的 OAuth 授权审批单。审批通过后将更新本地模拟授权。"}
            </p>
          )}
          {error && (
            <div className="setError" role="alert">
              {error}
            </div>
          )}
        </div>
        <footer>
          <button className="btn6" onClick={() => modal.current?.close()}>
            {preview ? "完成" : "取消"}
          </button>
          {!preview &&
            (api && !configured ? (
              <Link href="/settings">去配置应用</Link>
            ) : (
              <button className="btn6 blue6" disabled={busy || pending} onClick={confirm}>
                {api ? "提交授权审批" : "模拟确认"}
              </button>
            ))}
        </footer>
      </dialog>
    </div>
  )
}
