"use client"
import Link from "next/link"
import {
  AlarmClock,
  AlertCircle,
  Boxes,
  FileText,
  Printer,
  PackageX,
  ChartNoAxesCombined,
  Headset,
  RefreshCw,
  Truck,
  ArrowUpRight,
  ChevronRight,
} from "lucide-react"
import { active, remaining, risks, useJobs } from "@/lib/risk"
import { brt } from "@/lib/demo"
import { defaultRules, stockHealth } from "@/lib/stock-health"
import { configs, highCost, reports, stats, pct, money, target } from "@/lib/ads"
import { useLocal } from "@/lib/local"
import { readMock } from "@/lib/adapter"
import { queueNames } from "@/lib/operations"
import support from "@/mocks/support.json"
import "./home.css"

export default function Home() {
  const { jobs, counts, now } = useJobs()
  const [rules] = useLocal("p2.rules", defaultRules)
  const [tickets] = useLocal<Record<string, { state: string }>>("v5.tickets", {})
  const week = reports().slice(-7 * configs.length)
  const trouble = configs
    .map((c) => ({ ...c, ...stats(week.filter((r) => r.sku === c.sku)) }))
    .filter(highCost)
    .sort((a, b) => b.spend - a.spend)
  const pending = jobs.filter(active)
  const byQueue = (q: number) => pending.filter((j) => j.queue === q).length
  const cards = [
    ["已超时订单", counts[2], "/orders?risk=" + risks[2], AlertCircle, "立即核对"],
    ["即将超时订单", counts[1], "/orders?risk=" + risks[1], AlarmClock, "剩余 ≤ 2 小时"],
    ["待分配", byQueue(0), "/orders/assign", Boxes, "选择仓库"],
    ["待开票", byQueue(1), "/orders/invoice", FileText, "核对 NF-e"],
    ["待打单", byQueue(3), "/orders/print", Printer, "取面单 / 打印"],
    [
      "缺货 / 低库存 SKU",
      stockHealth(rules).filter((x) => x.low).length,
      "/inventory/overview?risk=low",
      PackageX,
      "按 SKU 去重",
    ],
    ["高花费低产出广告", trouble.length, "/bi/ads?risk=high", ChartNoAxesCombined, "近 7 天"],
    [
      "售后超时",
      support.cases.filter((t) => (tickets[t.id]?.state || t.state) === "超时").length,
      "/aftersales?risk=late",
      Headset,
      "跟进买家",
    ],
    [
      "同步失败",
      readMock("workbench").issues.filter((x) => x[1].includes("同步失败")).length,
      "/inventory/sync?risk=sync",
      RefreshCw,
      "核对库存来源",
    ],
    ["推仓失败", counts[6], "/orders?risk=" + risks[6], Truck, "检查推仓任务"],
  ] as const
  if (!now) return <p className="p-6">正在核对今日任务…</p>
  return (
    <main className="desk">
      <div className="title6">
        <h1>今日行动台</h1>
        <small>HLSBRASIL · 巴西站</small>
        <span className="dim6 push6">巴西时间 UTC−3　{brt(now)}</span>
      </div>
      <div className="actionTiles">
        {cards.map(([title, n, href, Icon, tip]) => (
          <Link key={title} href={href}>
            <div className="row6">
              <Icon size={16} />
              {title}
              <ArrowUpRight size={14} className="push6" />
            </div>
            <div className="row6">
              <strong>{n}</strong>
              <small>{tip}</small>
            </div>
          </Link>
        ))}
      </div>
      <div className="homeLists">
        <section className="box6">
          <div className="row6 cap6">
            <h2>发货优先级</h2>
            <small>按截止时间</small>
            <Link className="row6 link6 push6" href="/orders">
              履约风险 <ChevronRight size={14} />
            </Link>
          </div>
          <table>
            <thead>
              <tr>
                <th>发货时限</th>
                <th>订单 / SKU</th>
                <th>当前步骤</th>
                <th>卡点</th>
              </tr>
            </thead>
            <tbody>
              {pending.slice(0, 7).map((j) => (
                <tr key={j.id}>
                  <td>
                    <b className={j.minutes <= 0 ? "red6" : ""}>{remaining(j)}</b>
                    <small>{brt(j.deadlineAt).slice(5)}</small>
                  </td>
                  <td>
                    <Link href={"/orders?order=" + j.id} className="link6">
                      {j.id}
                    </Link>
                    <small>{j.sku}</small>
                  </td>
                  <td>{queueNames[j.queue]}</td>
                  <td>{j.reason || "可继续处理"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!pending.length && <div className="empty6">待履约订单已处理完毕</div>}
        </section>
        <section className="box6">
          <div className="row6 cap6">
            <h2>广告优化清单</h2>
            <Link className="row6 link6 push6" href="/bi/ads?risk=high">
              去优化 <ChevronRight size={14} />
            </Link>
          </div>
          <div className="dim6 px-4 pb-3">ACOS 超过 {target}% 或有花费且无订单</div>
          {trouble.map((t) => (
            <div key={t.sku} className="adPriority">
              <div className="row6">
                <b>{t.campaign}</b>
                <span className="push6 pill6 orange6">{t.orders ? "ACOS " + pct(t.acos) : "无订单"}</span>
              </div>
              <small>
                {t.sku} · 花费 R$ {money(t.spend)} · {t.orders} 单
              </small>
            </div>
          ))}
        </section>
      </div>
    </main>
  )
}
