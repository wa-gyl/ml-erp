export const names = { ml: "Mercado Livre", invoice: "NF-e", warehouse: "海外仓" }
export type Key = keyof typeof names
export type Setting = {
  key: Key
  status: "authorized" | "error" | "unconfigured"
  values: {
    [key: string]: string | number | string[] | undefined

    mapping?: string[]
    expires_at?: string
    refreshed_at?: string
    certificate_expiry?: string
  }
  last_checked_at: string | null
}
export const pathFor = (key: Key) => (key === "ml" ? "/settings" : "/settings/" + key)

export class UserError extends Error {}

export async function request<T>(path: string, method = "GET", body?: object): Promise<T> {
  const r = await fetch("/api/v1/settings/" + path, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json", "X-Owner-Approve": "true" } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await r.json()
  if (!r.ok) {
    const valid =
      data &&
      typeof data.code === "string" &&
      typeof data.message === "string" &&
      Object.keys(data).every((k) => ["code", "message", "field"].includes(k)) &&
      /[一-龥]/.test(data.message) &&
      !/trace|stack|sql|select |http|exception|\n|[{}]/i.test(data.message)
    throw new UserError(valid ? data.message : "操作未完成，请稍后重试")
  }
  return data
}

export async function session() {
  return (await request<{ active: boolean }>("session")).active
}
export async function authorized(key: Key) {
  if (!(await session())) return false
  return (await request<{ authorized: boolean }>("ready/" + key)).authorized
}
