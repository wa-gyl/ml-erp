"use client"
import { useCallback, useEffect, useState, FormEvent } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Building2,
  FileText,
  Warehouse,
  History,
  ShieldCheck,
  Plug,
  Save,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Upload,
  Store,
} from "lucide-react"
import { Key, Setting, request, session, names, pathFor } from "@/lib/integrations"
import { Empty } from "@/components/panel"
import "./settings.css"

const sections = [
  ["ml", "店铺与平台", Building2],
  ["invoice", "发票系统", FileText],
  ["warehouse", "海外仓", Warehouse],
  ["log", "操作日志", History],
] as const
const descriptions = {
  ml: "Mercado Livre · OAuth",
  invoice: "NF-e · 电子发票服务商",
  warehouse: "WMS · 订单推送",
}
const mappings = ["订单头", "收件人", "明细", "面单", "发票", "作业要求"]
const states = { authorized: "已授权", unconfigured: "未配置", error: "异常" }
type Log = { id: number; key: Key; action: string; result: string; detail: string; actor: string; ts: string }
function time(value: string | null) {
  return value ? new Date(value).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }) : "—"
}
function errorText(e: unknown) {
  return e instanceof Error ? e.message : "操作失败，请重试"
}
function ErrorLine({ text }: { text: string }) {
  return text ? (
    <div role="alert" className="setError">
      <AlertCircle size={15} />
      {text}
    </div>
  ) : null
}
function Login({ done }: { done: () => void }) {
  const [error, set] = useState("")
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    try {
      await request("session", "POST", { username: "owner", password: new FormData(form).get("password") })
      done()
    } catch (e) {
      set(errorText(e))
    } finally {
      form.reset()
    }
  }
  return (
    <form className="panel setLogin" onSubmit={login}>
      <h2>
        <KeyRound />
        登录店铺管理员账号
      </h2>
      <p>请使用本机 owner 密码查看集成配置与操作日志。</p>
      <input aria-label="owner 密码" type="password" name="password" required placeholder="owner 密码" />
      <button className="primary">登录</button>
      <ErrorLine text={error} />
    </form>
  )
}
function Logs({ rows }: { rows: Log[] }) {
  return (
    <section className="panel setLog">
      <header>
        <h2>
          <History />
          操作日志
        </h2>
        <span>最近 50 条 · 巴西时间 (BRT)</span>
      </header>
      <table>
        <thead>
          <tr>
            {["时间", "对象", "动作", "结果", "操作人"].map((s) => (
              <th key={s}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{time(r.ts)}</td>
              <td>{names[r.key]}</td>
              <td>{r.action}</td>
              <td title={r.detail}>
                <span className={"connection " + (r.result === "成功" ? "authorized" : "error")}>
                  {r.result}
                </span>
                {r.detail && " " + r.detail}
              </td>
              <td>{r.actor}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <Empty label="暂无操作记录" />}
    </section>
  )
}
function encode(file: File) {
  if (file.size > 1024 * 1024) throw new Error("A1 证书不能超过 1 MB")
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(",")[1])
    reader.onerror = () => reject(new Error("无法读取 A1 证书"))
    reader.readAsDataURL(file)
  })
}
function Card({ kind, row, change }: { kind: Key; row?: Setting; change: (r: Setting) => void }) {
  const [busy, run] = useState("")
  const [fileName, setFile] = useState("")
  const [dirty, edit] = useState(false)
  const [failure, choose] = useState("")
  const [error, warn] = useState("")
  const [success, note] = useState("")
  const [now, tick] = useState(Date.now)
  const v = row?.values
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const remaining = v?.expires_at ? Math.max(0, Math.ceil((Date.parse(v.expires_at) - now) / 1000)) : 0
  const days = v?.certificate_expiry ? Math.ceil((Date.parse(v.certificate_expiry) - now) / 86400000) : null
  const expired = (!!v?.expires_at && !remaining) || (days !== null && days <= 0)
  const status = expired ? "error" : row?.status || "unconfigured"
  const reason =
    error ||
    (expired ? (kind === "ml" ? "授权已过期，请重新授权" : "A1 证书已过期，请重新上传") : v?.error || "")
  async function submit(action: "save" | "test" | "oauth", form?: HTMLFormElement) {
    run(action)
    warn("")
    note("")
    try {
      if (action !== "save" && dirty) throw new Error("配置有改动，请先保存")
      let data: Setting
      if (form) {
        const values = new FormData(form)
        const body: Record<string, unknown> = { key: kind }
        for (const [key, val] of values.entries()) {
          if (val instanceof File) {
            if (val.size) body[key] = await encode(val)
          } else if (val !== "") body[key] = val
        }
        if (kind === "warehouse") body.mapping = values.getAll("mapping")
        data = await request<Setting>("integrations", "PUT", body)
        form
          .querySelectorAll<HTMLInputElement>('input[type="password"],input[type="file"]')
          .forEach((input) => {
            input.value = ""
          })
        setFile("")
        edit(false)
      } else
        data = await request<Setting>(
          "integrations/" + kind + "/" + action,
          "POST",
          action === "test" && failure ? { failure } : {},
        )
      change(data)
      if (!data.values.error)
        note(
          action === "save"
            ? "配置已保存，请完成授权验证"
            : action === "test"
              ? "测试连接成功"
              : "OAuth 授权成功",
        )
    } catch (e) {
      warn(errorText(e))
    } finally {
      run("")
    }
  }
  function input(name: string, label: string, type = "text", placeholder = "") {
    const hidden = type === "password"
    const saved = hidden && v?.[name]
    return (
      <label>
        {label}
        <input
          name={name}
          type={type}
          required={!saved && name !== "password"}
          minLength={hidden && name !== "password" ? 5 : undefined}
          autoComplete={hidden ? "new-password" : "off"}
          defaultValue={hidden ? "" : v?.[name] || ""}
          placeholder={saved ? "••••••••" + saved + "　留空保留" : placeholder || "请输入"}
        />
      </label>
    )
  }
  function select(name: string, label: string, options: string[]) {
    return (
      <label>
        {label}
        <select name={name} defaultValue={v?.[name] || options[0]}>
          {options.map((s) => (
            <option value={s} key={s}>
              {s === "custom" ? "自定义" : s}
            </option>
          ))}
        </select>
      </label>
    )
  }
  const Icon = kind === "ml" ? Building2 : kind === "invoice" ? FileText : Warehouse
  return (
    <section className="panel setCard">
      <header>
        <h2>
          <Icon />
          {sections.find((s) => s[0] === kind)?.[1]}
        </h2>
        <span>{descriptions[kind]}</span>
        <span className={"connection ml-auto " + status}>{states[status]}</span>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!e.currentTarget.checkValidity()) {
            warn("请检查必填项、网址格式及密钥长度（至少 5 位）")
            return
          }
          submit("save", e.currentTarget)
        }}
        noValidate
        autoComplete="off"
      >
        <fieldset
          disabled={!!busy}
          onChange={() => {
            edit(true)
            note("")
            warn("")
          }}
        >
          <h3>授权配置</h3>
          <div className="setGrid">
            {kind === "ml" && (
              <>
                {input("app_id", "APP_ID")}
                {input("client_secret", "Client Secret", "password")}
                <div className="oauthBox wide">
                  <div>
                    OAuth 授权状态
                    <div>
                      <span
                        className={
                          "connection " + (expired ? "error" : remaining ? "authorized" : "unconfigured")
                        }
                      >
                        {expired ? "已过期" : remaining ? "已授权" : "未授权"}
                      </span>
                    </div>
                  </div>
                  <div>
                    access_token 剩余时间
                    <b>
                      {remaining
                        ? [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
                            .map((n) => String(n).padStart(2, "0"))
                            .join(":")
                        : "—"}
                    </b>
                  </div>
                  <div>
                    refresh_token 最近刷新<b>{time(v?.refreshed_at || null)}</b>
                  </div>
                  <button type="button" className="outlineBtn" onClick={() => submit("oauth")}>
                    <KeyRound size={14} />
                    OAuth 授权
                  </button>
                </div>
                <h3 className="wide">店铺列表</h3>
                <div className="storeRow wide">
                  <Store size={16} />
                  HLSBRASIL · 巴西站<span className="ml-auto">Mercado Livre</span>
                </div>
              </>
            )}
            {kind === "invoice" && (
              <>
                {select("provider", "服务商", [
                  "focus_nfe",
                  "nuvem_fiscal",
                  "tecnospeed",
                  "plugnotas",
                  "custom",
                ])}
                {input("base_url", "API Base URL", "url", "https://…")}
                {input("api_token", "API Token", "password")}
                {input("cnpj", "CNPJ", "text", "14 位数字")}
                {input("ie", "IE")}
                {select(
                  "uf",
                  "UF",
                  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(
                    " ",
                  ),
                )}
                {select("regime", "公司税制", ["Simples Nacional", "MEI", "Regime Normal"])}
                {input("tax", "默认税种")}
                {input("series", "序列号")}
                {input("first_number", "起始编号", "number")}
                <h3 className="wide">
                  <Upload size={15} /> A1 证书
                </h3>
                <label>
                  证书文件（.pfx / .p12）
                  <span className="setFile">
                    <span>选择证书</span>
                    {fileName || (days === null ? "未选择文件" : "已上传 · 可重新选择")}
                    <input
                      type="file"
                      accept=".pfx,.p12"
                      name="certificate"
                      required={days === null}
                      onChange={(e) => setFile(e.target.files?.[0]?.name || "")}
                    />
                  </span>
                </label>
                {input("password", "证书密码", "password", "仅用于本地解析")}
                <div className={"wide expiry " + (days !== null && days < 30 ? "soon" : "")}>
                  {days === null
                    ? "尚未上传证书"
                    : v?.certificate_expiry?.slice(0, 10) +
                      " 到期 · " +
                      (days <= 0 ? "已过期" : "剩余 " + days + " 天" + (days < 30 ? "，请及时续期" : ""))}
                </div>
              </>
            )}
            {kind === "warehouse" && (
              <>
                {input("name", "仓库名称")}
                {input("code", "编码")}
                {input("base_url", "API Base URL", "url", "https://…")}
                {select("mode", "推送方式", ["API 直推", "文件 outbox"])}
                {input("app_key", "AppKey")}
                {input("app_secret", "AppSecret", "password")}
                <h3 className="wide">推送字段映射</h3>
                <div className="wide mappingChecks">
                  {mappings.map((m) => (
                    <label key={m}>
                      <input
                        name="mapping"
                        value={m}
                        type="checkbox"
                        defaultChecked={v?.mapping?.includes(m)}
                      />
                      {m}
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>
        </fieldset>
        <ErrorLine text={reason} />
        {!reason && success && (
          <div role="status" className="setSuccess">
            <CheckCircle2 size={15} />
            {success}
          </div>
        )}
        <footer>
          <div>
            最后验证　{time(row?.last_checked_at || null)}　 ·　 操作人　{row?.last_actor || "—"}
          </div>
          <select aria-label="模拟结果" value={failure} onChange={(e) => choose(e.target.value)}>
            <option value="">模拟成功</option>
            <option value="timeout">模拟超时</option>
            <option value="denied">模拟凭证无效</option>
          </select>
          <button type="button" className="outlineBtn" disabled={!!busy} onClick={() => submit("test")}>
            <Plug size={15} />
            {busy === "test" ? "测试中…" : "测试连接"}
          </button>
          <button className="primary" disabled={!!busy}>
            <Save size={14} />
            保存
          </button>
        </footer>
      </form>
    </section>
  )
}
export default function Settings() {
  const slug = usePathname().split("/")[2]
  const section = sections.find((s) => s[0] === slug)?.[0] || "ml"
  const [rows, set] = useState<Setting[]>([])
  const [logs, write] = useState<Log[]>([])
  const [state, mode] = useState("loading")
  const [error, warn] = useState("")
  const load = useCallback(async () => {
    try {
      mode("loading")
      if (!(await session())) {
        mode("login")
        return
      }
      set(await request<Setting[]>("integrations"))
      if (section === "log") write(await request<Log[]>("logs"))
      mode("ready")
    } catch (e) {
      warn(errorText(e))
      mode("error")
    }
  }, [section])
  useEffect(() => {
    load()
  }, [load])
  return (
    <main className="settingsView">
      <aside className="panel">
        <h2>系统设置</h2>
        {sections.map(([id, title, Icon]) => (
          <Link
            key={id}
            href={id === "log" ? "/settings/log" : pathFor(id)}
            aria-current={section === id ? "page" : undefined}
          >
            <Icon size={16} />
            {title}
            {id !== "log" && <i className={rows.find((r) => r.key === id)?.status || "unconfigured"} />}
          </Link>
        ))}
      </aside>
      <div>
        <div className="setTip">
          <ShieldCheck size={15} />
          本地模拟 · 不向外部系统发送数据，密钥仅显示后四位。
        </div>
        {state === "loading" ? (
          <div className="skeleton">
            <section />
          </div>
        ) : state === "login" ? (
          <Login done={load} />
        ) : state === "error" ? (
          <section className="panel setLogin">
            <ErrorLine text={error} />
            <button className="outlineBtn" onClick={load}>
              重试
            </button>
          </section>
        ) : section === "log" ? (
          <Logs rows={logs} />
        ) : (
          <Card
            key={section}
            kind={section}
            row={rows.find((r) => r.key === section)}
            change={(item) => set((old) => [...old.filter((r) => r.key !== item.key), item])}
          />
        )}
      </div>
    </main>
  )
}
