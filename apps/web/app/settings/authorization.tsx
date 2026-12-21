import { useEffect, useState } from "react"
import Link from "next/link"
import { Store, ShieldCheck, ExternalLink } from "lucide-react"
import { useLocal } from "@/lib/local"
import { useResource } from "@/components/operation-form"
import { message, request, useOperations } from "@/components/local-operations"

type Status = {
  authorized: boolean
  ready: boolean
  redirect_uri: string
  app_id?: string
  seller_id?: number
  expires_at?: string
  problem?: string
}

export default function Authorization() {
  const api = useOperations()
  const [, enter] = useLocal("backend-m2", false)
  return (
    <div className="mlAuth">
      <section className="panel">
        <header>
          <h1>店铺授权</h1>
          <span>Mercado Livre · 巴西站</span>
          {api && (
            <Link className="ml-auto" href="/settings">
              应用配置
            </Link>
          )}
        </header>
        <div className="mlNotice">
          <ShieldCheck size={17} />
          真实 OAuth 授权 · 只在美客多官网输入卖家账号和密码。授权后可只读同步订单、商品和平台可售库存，不会执行发货。
        </div>
        {api ? (
          <Live />
        ) : (
          <div className="mlConfirm">
            <strong>
              <Store size={18} />
              HLSBRASIL · 巴西站
            </strong>
            <p>当前为演示模式，无法读取真实授权状态。请先使用 ERP 管理账号登录。</p>
            <button className="btn6 blue6 mt-4" onClick={() => enter(true)}>
              登录 ERP，开始授权
            </button>
          </div>
        )}
      </section>
      <section className="panel">
        <header>
          <h2>授权流程</h2>
        </header>
        <ol>
          {[
            ["配置应用", "在开发者后台登记 HTTPS 回调并启用 PKCE。保存应用配置后单独批准。"],
            ["核对卖家 ID", "填写美客多账号的数字 ID，提交真实授权申请并在审批中心批准。"],
            ["官网确认", "批准后 30 分钟内从本页进入官网，使用同一浏览器在 10 分钟内完成授权。"],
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
    </div>
  )
}

function Live() {
  const { data, loading } = useResource<Status>("ml/status")
  const api = useOperations()!
  const [seller, edit] = useState("")
  const [busy, wait] = useState(false)
  const [error, warn] = useState("")
  const [sent, note] = useState(false)
  const [now, tick] = useState(Date.now)
  const [id] = useState(() => crypto.randomUUID())
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 10000)
    return () => clearInterval(timer)
  }, [])
  if (!data) return loading
  const pending = sent || api.approvals.some((a) => a.action === "美客多真实授权" && a.status === "pending")
  const expired = !!data.expires_at && Date.parse(data.expires_at) <= now
  const active = data.authorized && !expired
  const outcome = new URLSearchParams(location.search).get("oauth")
  const callbackError =
    outcome === "cancelled"
      ? "已取消官网授权。"
      : outcome === "failed"
        ? "授权失败，请核对卖家 ID、应用凭证、回调地址和网络后重新申请。"
        : ""
  const sameOrigin = data.redirect_uri === location.origin + "/api/v1/ml/callback"
  async function run(action: "requests" | "authorize" | "refresh") {
    if (busy) return
    wait(true)
    warn("")
    try {
      if (action === "requests") {
        const problem = await api.propose("ml/requests", { seller_id: data?.seller_id ?? seller }, "POST", id)
        if (problem) warn(problem)
        else note(true)
      } else if (action === "authorize") {
        const result = await request<{ authorization_url: string }>("ml/authorize", {})
        const url = new URL(result.authorization_url)
        if (url.origin !== "https://auth.mercadolivre.com.br" || url.pathname !== "/authorization")
          throw new Error("授权地址无效")
        location.assign(url.href)
        return
      } else {
        await request("ml/refresh", {})
        location.replace("/settings/authorization")
        return
      }
    } catch (e) {
      warn(message(e))
    }
    wait(false)
  }
  return (
    <>
      {active && <Link href="/" className="btn6 blue6 m-3">进入经营总览同步数据</Link>}
      <div className="mlStores">
        <div>店铺</div>
        <div>卖家 ID</div>
        <div>真实授权</div>
        <div>到期时间（巴西）</div>
        <div>应用 ID</div>
        <strong>
          <Store size={16} />
          {data.seller_id ? "MLB" : "待绑定"}
        </strong>
        <span>{data.seller_id ?? "—"}</span>
        <div>
          <span className={"connection " + (active ? "authorized" : expired ? "error" : "unconfigured")}>
            {active ? "已授权" : expired ? "已过期" : "未授权"}
          </span>
        </div>
        <span>
          {data.expires_at
            ? new Date(data.expires_at).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" })
            : "—"}
        </span>
        <span>{data.app_id ?? "—"}</span>
      </div>
      <div className="mlConfirm">
        <label>
          应用回调地址（Redirect URI）
          <input
            className="w-full my-2"
            readOnly
            onFocus={(e) => e.target.select()}
            value={data.redirect_uri || "未配置"}
          />
        </label>
        {(error || callbackError) && (
          <div role="alert" className="setError">
            {error || callbackError}
          </div>
        )}
        {data.problem ? (
          <p>
            {data.problem}　<Link href="/settings">应用配置</Link>
          </p>
        ) : !sameOrigin ? (
          <p role="alert">请使用与回调地址相同的 HTTPS 域名打开此页。</p>
        ) : pending ? (
          <Link href="/approvals">授权待审批 · 前往审批中心</Link>
        ) : data.ready ? (
          <button className="btn6 blue6" disabled={busy} onClick={() => run("authorize")}>
            前往美客多官网授权 <ExternalLink size={15} />
          </button>
        ) : (
          <form
            className="flex items-center gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void run("requests")
            }}
          >
            <input
              aria-label="卖家 ID"
              inputMode="numeric"
              required
              pattern="[1-9][0-9]{0,18}"
              placeholder="美客多卖家 ID"
              readOnly={!!data.seller_id}
              value={data.seller_id ?? seller}
              onChange={(e) => edit(e.target.value)}
            />
            <button className="btn6 blue6" disabled={busy}>
              {data.seller_id ? "申请重新授权" : "提交授权审批"}
            </button>
            {data.seller_id && data.expires_at && Date.parse(data.expires_at) - now <= 300000 && (
              <button className="btn6" type="button" disabled={busy} onClick={() => run("refresh")}>
                刷新授权
              </button>
            )}
          </form>
        )}
      </div>
    </>
  )
}
