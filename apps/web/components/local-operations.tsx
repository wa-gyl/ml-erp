"use client"
import { useState } from "react"
import type { Insight } from "@/lib/insights/rules"

export function LocalOperations({ exit }: { exit: () => void }) {
  const [rows, setRows] = useState<Insight[] | null>(null)
  const [kind, select] = useState("订单")
  const [error, warn] = useState("")
  const [busy, setBusy] = useState(false)

  async function load(form: HTMLFormElement) {
    const password = new FormData(form).get("password")
    form.reset()
    warn("")
    setBusy(true)
    try {
      const login = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "owner", password }),
      })
      if (!login.ok) {
        warn(login.status === 401 ? "密码错误，请重新输入。" : "请检查本地 owner 登录配置。")
        return
      }
      const { access_token } = await login.json()
      const result = await fetch("/api/v1/ops/insights", {
        cache: "no-store",
        headers: { Authorization: "Bearer " + access_token },
      })
      if (!result.ok) throw new Error()
      setRows(await result.json())
    } catch {
      warn("无法读取本地数据，请确认 API 与数据库已启动。")
    } finally {
      setBusy(false)
    }
  }

  const visible = rows?.filter((i) => i.objectType === kind)
  return (
    <main className="desk">
      <div className="title6">
        <h1>本地 API · 规则洞察</h1>
        <small>只读快照 · 广告近 30 天 · 不连接外部平台</small>
        <button className="btn6 push6" onClick={exit}>返回演示模式</button>
      </div>
      {error && <p role="alert" className="cap6 red6">{error}</p>}
      {!rows ? (
        <form className="box6 cap6 row6" onSubmit={(e) => {
          e.preventDefault()
          void load(e.currentTarget)
        }}>
          <label>owner 密码　<input required name="password" type="password" autoComplete="current-password" /></label>
          <button className="btn6 blue6" disabled={busy}>登录并读取</button>
        </form>
      ) : (
        <section className="box6">
          <div className="tabs6">
            {["订单", "活动", "SKU"].map(t => (
              <button key={t} aria-pressed={kind === t} onClick={() => select(t)}>{t}</button>
            ))}
            <button className="push6" onClick={() => setRows(null)}>退出只读视图</button>
          </div>
          {visible?.length ? (
            <table>
              <thead><tr><th>对象</th><th>规则</th><th>建议</th><th>影响</th></tr></thead>
              <tbody>
                {visible.map(i => (
                  <tr key={i.id}>
                    <td>{i.object}</td><td>{i.message}</td>
                    <td>{i.severity === "info" ? "仅提示" : i.suggestedAction.map(a => a.button).join(" / ")}</td>
                    <td>{i.estimatedImpact}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="cap6">当前没有此类洞察，请确认已导入本地数据。</p>}
        </section>
      )}
    </main>
  )
}
