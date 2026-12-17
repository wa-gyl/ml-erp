import { adRules, byPriority } from "./insights/rules"
import type { stockHealth } from "./stock-health"
import seed from "@/mocks/ads.json"
import { product, readMock } from "./adapter"
import { dateAt, day, fmt, sum } from "./bi"

export const unavailable = "接口未接入"

export const actions = [
  "调整目标 ROAS",
  "改预算",
  "暂停",
  "恢复",
  "改主图",
  "改标题",
  "改售价",
  "补货",
] as const
export type Change = {
  sku: string
  action: (typeof actions)[number]
  value: string
  time: number
  before?: string
  after?: string
}
export const dimensions = ["活动", "SKU"]
type ProductAds = {
  target: string | null
  observation: string
  tips: string[]
  closedDays?: number
  closedUsage?: number | null
  closedRoas?: number | null
}
export const configs = seed.map((row) => {
  const [sku, campaign] = row.slice(0, 2).map(String)
  const [rating, budget, bid, impressions, clicks, spend, orders, organic, visits] = row.slice(2, 11).map(Number)
  const item = product(sku)
  const order = readMock("orders").find((o) => o.sku === sku)!
  return {
    sku,
    campaign,
    family: "F-"+(801+readMock("products").indexOf(item)),
    listing: readMock("mapping").find(m=>m.sku===sku)?.listing ?? null,
    rating,
    budget,
    bid,
    productAds: {target: row[13] ? String(row[13]) : null, observation: "演示模式", tips: []} as ProductAds,
    impressions,
    clicks,
    spend,
    orders,
    organic,
    visits,
    price: Math.round(order.price * 100),
    name: item.name,
    photo: item.photo,
    paused: row[11] === true,
    strategy: String(row[12]),
  }
})
export type Config = (typeof configs)[number]
// Explicit synthetic counts and cent amounts. One SKU per demo campaign.
export function reports(length = 30, end = dateAt()) {
  const last = Date.parse(end) / day
  return Array.from({ length }, (_, index) => {
    const serial = last - length + index + 1
    const date = new Date(serial * day).toISOString().slice(0, 10)
    return configs.map((c, i) => {
      const d = (((serial * 5 + i * 3) % 13) + 13) % 13,
        old = Math.floor(serial / 7) % 2 === 0
      const orders = c.orders === 0 ? 0 : Math.max(0, c.orders + (d % 5) - 2 + (old ? 1 : 0))
      const units = orders + (orders > 0 && d % 3 === 0 ? 1 : 0),
        organic = c.organic + (d % 4)
      return {
        date,
        sku: c.sku,
        impressions: c.impressions + 47 * d - (old ? 230 : 0),
        clicks: c.clicks + 2 * d - (old ? 5 : 0),
        spend: c.spend + 51 * d - (old ? 300 : 0),
        orders,
        units,
        organic,
        sales: units * c.price,
        total: (organic + units) * c.price,
        budget: c.budget,
        visits: c.visits + d * 4,
        listingOrders: orders + organic,
      }
    })
  }).flat()
}
export type Daily = ReturnType<typeof reports>[number]
export const ratio = (n: number, d: number) => (d ? n / d : null)
export function stats(rows: Daily[]) {
  const add = (k: keyof Omit<Daily, "date" | "sku">) => sum(rows.map((r) => r[k]))
  const impressions = add("impressions"),
    clicks = add("clicks"),
    spend = add("spend"),
    orders = add("orders"),
    sales = add("sales"),
    total = add("total"),
    budget = add("budget"),
    visits = add("visits")
  return {
    impressions,
    clicks,
    ctr: ratio(clicks, impressions),
    cpc: ratio(spend, clicks),
    spend,
    orders,
    conversion: ratio(orders, clicks),
    sales,
    acos: ratio(spend, sales),
    roas: ratio(sales, spend),
    cpa: ratio(spend, orders),
    tacos: ratio(spend, total),
    usage: ratio(spend, budget),
    organic: add("organic"),
    units: add("units"),
    total,
    budget,
    visits,
    listing: ratio(add("listingOrders"), visits),
  }
}
export type Metrics = ReturnType<typeof stats>

export const money = (c: number) => fmt(c / 100, true)
export const pct = (v: number | null) => (v === null ? unavailable : fmt(v * 100, true) + "%")
export const labels = {
  impressions: "广告展现",
  clicks: "点击",
  ctr: "CTR",
  cpc: "平均点击成本 CPC",
  spend: "广告花费",
  orders: "广告订单",
  conversion: "广告转化率",
  sales: "广告销售额",
  acos: "ACOS",
  roas: "ROAS",
  cpa: "每单成本",
  tacos: "TACOS",
  usage: "预算使用率",
  organic: "自然销量",
  units: "广告销量",
  total: "总销售额",
  budget: "累计预算",
  visits: "链接访问",
  listing: "链接转化率",
}
export const keys = Object.keys(labels) as (keyof Metrics)[]
export function display(s: Metrics, k: keyof Metrics) {
  const v = s[k]
  if (v === null) return unavailable
  if (["ctr", "conversion", "acos", "tacos", "usage", "listing"].includes(k)) return pct(v)
  if (["cpc", "spend", "sales", "cpa", "total", "budget"].includes(k)) return money(v)
  return fmt(v, k === "roas")
}
export function applied(c: Config, changes: Change[]) {
  const history = changes.filter((x) => x.sku === c.sku)
  const latest = (a: Change["action"]) => history.find((x) => x.action === a)?.value
  const toggle = history.find((x) => x.action === "恢复" || x.action === "暂停")
  return {
    ...c,
    history,
    paused: toggle ? toggle.action === "暂停" : c.paused,
    productAds: {...c.productAds, target: latest("调整目标 ROAS") ?? c.productAds.target},
    budget: Number(latest("改预算") ?? c.budget),
    price: Number(latest("改售价") ?? c.price),
    name: latest("改标题") || c.name,
    photo: Number(latest("改主图") ?? c.photo),
    restock: sum(history.filter((x) => x.action === "补货").map((x) => Number(x.value))),
  }
}

export function analyzeAds(rows: Daily[], health: ReturnType<typeof stockHealth>, log: Change[]) {
  return configs
    .map((c) => {
      const item = applied(c, log),
        days = rows.filter((r) => r.sku === c.sku),
        s = stats(days),
        stock = health.find((x) => x.sku === c.sku)!
      const result = adRules({
        ...s,
        campaign: item.campaign,
        targetRoas: Number(item.productAds.target) || null,
        paused: item.paused,
        strategy: item.strategy,
        available: stock.available,
      })
      return {
        ...result,
        item,
        days,
        s,
        stock,
        suggestion: item.paused
          ? ("恢复" as const)
          : (result.issue?.suggestedAction[0].action ?? ("调整目标 ROAS" as const)),
      }
    })
    .sort(byPriority)
}
