"use client"
import Link from "next/link"
import {
  AlarmClock,
  Boxes,
  FileText,
  Printer,
  PackageX,
  ChartNoAxesCombined,
  Headset,
  RefreshCw,
  Truck,
  ArrowUpRight,
} from "lucide-react"
import { active, risks, useJobs } from "@/lib/risk"
import { brt } from "@/lib/demo"
import { defaultRules, stockHealth } from "@/lib/stock-health"
import { configs, highCost, reports, stats } from "@/lib/ads"
import { useLocal } from "@/lib/local"
import { readMock } from "@/lib/adapter"
import support from "@/mocks/support.json"
import "./home.css"

export default function Home() {
  const { jobs, counts, now } = useJobs()
  const [rules] = useLocal("p2.rules", defaultRules)
  const [tickets] = useLocal<Record<string, { state: string }>>("v5.tickets", {})
  const period = reports()
  const trouble = configs
    .map((c) => ({ ...c, ...stats(period.filter((r) => r.sku === c.sku)) }))
    .filter(highCost)

  const pending = jobs.filter(active)
  const byQueue = (q: number) => pending.filter((j) => j.queue === q).length
  const priority = [
    ["即将超时 / 已超时订单", counts[1] + counts[2], "/orders?risk=urgent", AlarmClock, "先处理发货时限"],
    [
      "缺货 / 低库存 SKU",
      stockHealth(rules).filter((x) => x.low).length,
      "/inventory/overview?risk=low",
      PackageX,
      "按 SKU 去重",
    ],
    ["高花费低产出广告", trouble.length, "/bi/ads?risk=high", ChartNoAxesCombined, "近 30 天"],
  ] as const
  const other = [
    ["待分配", byQueue(0), "/orders/assign", Boxes, "选择仓库"],
    ["待开票", byQueue(1), "/orders/invoice", FileText, "核对 NF-e"],
    ["待打单", byQueue(3), "/orders/print", Printer, "取面单 / 打印"],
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

      {[...priority, ...other].every((c) => !c[1]) ? (
        <section className="box6 cap6">今天没有需要处理的</section>
      ) : (
        <>
          <div className="actionTiles">
            {priority
              .filter((c) => c[1] > 0)
              .map(([title, n, href, Icon, tip]) => (
                <Link key={title} href={href}>
                  <Icon size={20} />
                  <div>
                    <b>{title}</b>
                    <small>{tip}</small>
                  </div>
                  <strong>{n}</strong>
                  <ArrowUpRight size={16} />
                </Link>
              ))}
          </div>
          <details className="box6">
            <summary>其他待办</summary>
            {other.map(([title, n, href, Icon, tip]) => (
              <Link className="row6 cap6" key={title} href={href}>
                <Icon size={16} />
                {title}
                <small>{tip}</small>
                <b className="push6">{n}</b>
                <ArrowUpRight size={14} />
              </Link>
            ))}
          </details>
        </>
      )}
    </main>
  )
}
