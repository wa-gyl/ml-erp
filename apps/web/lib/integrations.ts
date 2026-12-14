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
    error?: string
  }
  last_checked_at: string | null
  last_actor: string
}
export const pathFor = (key: Key) => (key === "ml" ? "/settings" : "/settings/" + key)

export async function request<T>(path: string, method = "GET", body?: object): Promise<T> {
  const r = await fetch("/api/v1/settings/" + path, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json", "X-Owner-Approve": "true" } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await r.json()
  if (!r.ok) throw new Error(data.message)
  return data
}

export async function session() {
  return (await request<{ active: boolean }>("session")).active
}
export async function authorized(key: Key) {
  if (!(await session())) return false
  return (await request<{ authorized: boolean }>("ready/" + key)).authorized
}
