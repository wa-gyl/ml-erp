"use client"
import { useState, FormEvent, Fragment } from "react"
import { FileClock, ScrollText, ShieldCheck, Search, ChevronDown } from "lucide-react"
import { names, Key } from "@/lib/integrations"

const samples = [
  [
    "2026-12-15 14:32:08",
    "ERROR",
    "inventory",
    "/api/v1/inventory/sync/wms",
    503,
    "库存同步超时",
    "a84df310d8204d29",
    "上游响应超时，未更新仓库快照。",
  ],
  [
    "2026-12-15 13:24:16",
    "WARN",
    "api",
    "/api/v1/auth/login",
    401,
    "登录验证失败",
    "d3509cc8a124407e",
    "凭据未通过验证，未签发令牌。",
  ],
  [
    "2026-12-14 18:05:22",
    "ERROR",
    "api",
    "/api/v1/settings/integrations",
    500,
    "配置读取异常",
    "c11aef282a754403",
    "模拟堆栈 · integration.py → read → decrypt",
  ],
  [
    "2026-12-14 10:11:35",
    "INFO",
    "api",
    "/healthz",
    200,
    "健康检查通过",
    "413fcfbd601d4587",
    "服务可用，数据库已连接。",
  ],
] as const
const levels = ["ERROR", "WARN", "INFO"]
type Audit = {
  id: number
  key: Key
  action: string
  result: string
  detail: string
  actor: string
  ts: string
}
const example: Audit[] = [
  {
    id: 1,
    key: "warehouse",
    actor: "owner",
    ts: "2026-12-15T16:40:00Z",
    action: "保存配置",
    result: "成功",
    detail: "海外仓推送方式更新",
  },
]
function SystemLogs() {
  const [start, from] = useState(""),
    [end, to] = useState(""),
    [level, setLevel] = useState(""),
    [query, search] = useState(""),
    [active, expand] = useState("")
  const filtered = samples.filter(
    (row) =>
      (!start || row[0] >= start) &&
      (!end || row[0].slice(0, 10) <= end) &&
      (!level || row[1] === level) &&
      row.join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <>
      <h1>
        系统日志 <small>模拟数据 · 巴西时间</small>
      </h1>
      <div className="admFilters">
        <input type="date" aria-label="起始日期" value={start} onChange={(e) => from(e.target.value)} /> 至{" "}
        <input type="date" aria-label="结束日期" value={end} onChange={(e) => to(e.target.value)} />
        <select aria-label="级别" value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="">全部级别</option>
          {levels.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <label>
          <Search size={16} />
          <input
            aria-label="关键词"
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="搜索追踪号、接口或错误消息"
          />
        </label>
        <button
          onClick={() => {
            from("")
            to("")
            setLevel("")
            search("")
            expand("")
          }}
        >
          重置
        </button>
      </div>
      <table>
        <thead>
          <tr>
            {["时间", "级别", "服务", "接口", "状态码", "错误消息", "trace_id", "详情"].map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filtered.map((row) => {
            const id = row[6]
            return (
              <Fragment key={id}>
                <tr>
                  {row.slice(0, 7).map((v, i) => (
                    <td key={i} className={i === 1 ? row[1] : ""}>
                      {v}
                    </td>
                  ))}
                  <td>
                    <button
                      aria-label="展开详情"
                      aria-expanded={active === id}
                      onClick={() => expand(active === id ? "" : id)}
                    >
                      <ChevronDown size={16} />
                    </button>
                  </td>
                </tr>
                {active === id && (
                  <tr>
                    <td colSpan={8} className="admDetail">
                      {row[7]}
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
      {!filtered.length && (
        <p>{start && end && start > end ? "开始日期不能晚于结束日期" : "没有符合条件的记录"}</p>
      )}
    </>
  )
}
export default function Admin() {
  const [rows, setRows] = useState<Audit[] | null>(null),
    [audit, showAudit] = useState(false),
    [error, setError] = useState(""),
    [busy, wait] = useState(false)
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const key = String(new FormData(e.currentTarget).get("key"))
    e.currentTarget.reset()
    wait(true)
    setError("")
    try {
      const r = await fetch("/api/v1/admin/audit", {
        headers: { "X-Admin-Key": key },
        cache: "no-store",
        credentials: "omit",
      })
      if (!r.ok) {
        setError(
          r.status === 403
            ? "未启用审计访问或密钥无效，请核对管理员配置。"
            : "无法读取审计记录，请稍后重试。",
        )
        return
      }
      setRows(await r.json())
    } catch {
      setError("无法读取审计记录，请稍后重试。")
    } finally {
      wait(false)
    }
  }
  if (!rows)
    return (
      <form onSubmit={login}>
        <ShieldCheck size={32} />
        <h1>管理员登录</h1>
        <p>登录占位 · 正式身份系统尚未接入。查看真实操作日志需独立管理员密钥。</p>
        <input
          type="password"
          autoComplete="off"
          name="key"
          required
          aria-label="管理员密钥"
          placeholder="请输入管理员密钥"
        />
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="admPrimary">
          {busy ? "验证中…" : "验证并进入"}
        </button>
        <button disabled={busy} type="button" onClick={() => setRows(example)}>
          预览模拟数据
        </button>
      </form>
    )
  return (
    <div className="admMain">
      <nav>
        <button aria-pressed={!audit} onClick={() => showAudit(false)}>
          <ScrollText size={16} />
          系统日志
        </button>
        <button aria-pressed={audit} onClick={() => showAudit(true)}>
          <FileClock size={16} />
          操作日志
        </button>
        <button
          onClick={() => {
            setRows(null)
            showAudit(false)
            setError("")
          }}
        >
          退出
        </button>
      </nav>
      <section>
        {!audit ? (
          <SystemLogs />
        ) : (
          <>
            <h1>
              操作日志 <small>{rows === example ? "模拟数据" : "最近 50 条"} · 巴西时间</small>
            </h1>
            <table>
              <thead>
                <tr>
                  {["时间", "对象", "动作", "结果", "操作人"].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{new Date(r.ts).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" })}</td>
                    <td>{names[r.key]}</td>
                    <td>{r.action}</td>
                    <td>
                      {r.result} {r.detail}
                    </td>
                    <td>{r.actor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <p>暂无操作记录</p>}
          </>
        )}
      </section>
    </div>
  )
}
