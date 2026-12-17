"use client"
import { useOperations } from "@/components/local-operations"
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
import { RuleNote } from "@/components/rule-note"
import { homeConclusion, byPriority } from "@/lib/insights/rules"
import { analyzeAds, Change, reports } from "@/lib/ads"
import { useLocal } from "@/lib/local"
import { readMock } from "@/lib/adapter"
import support from "@/mocks/support.json"
import "./home.css"
import { Overview } from "@/components/bi/overview"

export default function Home() {
  const { jobs, counts, now } = useJobs()
  const [rules] = useLocal("p2.rules", defaultRules)
  const [tickets] = useLocal<Record<string, { state: string }>>("v5.tickets", {})
  const [log] = useLocal<Change[]>("v6.ads", [])
  const api = useOperations()
  const health = api ? [] : stockHealth(rules)
  const inventory = api ? api.findings.filter((x,i,all) => x.objectType === "SKU" && all.findIndex(f => f.object.split(" · ")[0] === x.object.split(" · ")[0]) === i) : health.flatMap((x) => x.findings.slice(0, 1)).sort(byPriority)
  const trouble = api ? api.adTodos : analyzeAds(reports(), health, log).flatMap((x) => (x.highCost && x.issue ? [x.issue] : []))
  const urgent = jobs.filter((j) => j.urgent)
  const pending = jobs.filter(active)
  const byQueue = (q: number) => pending.filter((j) => j.queue === q).length
  const priority = [
    ["即将超时 / 已超时订单", urgent.length, "/orders?risk=urgent", AlarmClock, urgent[0]?.button],
    [
      "缺货 / 低库存 SKU",
      inventory.length,
      "/inventory/overview?risk=low",
      PackageX,
      inventory[0]?.suggestedAction[0].button,
    ],
    [
      api ? "广告阶段提醒" : "高花费低产出广告",
      api?.adCount ?? trouble.length,
      "/bi/ads?risk=high",
      ChartNoAxesCombined,
      api?.adHint ?? "近 30 天 · " + trouble[0]?.suggestedAction[0].button,
    ],
  ] as const
  const other = [
    ["待分配", byQueue(0), "/orders/assign", Boxes, "选择仓库"],
    ["待开票", byQueue(1), "/orders/invoice", FileText, "核对 NF-e"],
    ["待打单", byQueue(3), "/orders/print", Printer, "取面单 / 打印"],
    [
      "售后超时",
      api?.late ?? support.cases.filter((t) => (tickets[t.id]?.state || t.state) === "超时").length,
      "/aftersales?risk=late",
      Headset,
      "跟进买家",
    ],
    [
      "同步失败",
      api?.syncFailures ?? readMock("workbench").issues.filter((x) => x[1].includes("同步失败")).length,
      "/inventory/sync?risk=sync",
      RefreshCw,
      "核对库存来源",
    ],
    ["推仓失败", counts[6], "/orders?risk=" + risks[6], Truck, "检查推仓任务"],
  ] as const
  if (!now) return <p className="p-6">正在核对今日任务…</p>
  return (
    <main className="desk">
      <Overview />
      <section id="today">
      <div className="title6">
        <h1>今日行动台</h1>
        <small>{api?.store ?? "HLSBRASIL"} · 巴西站</small>
        <span className="dim6 push6">巴西时间 UTC−3　{brt(now)}</span>
      </div>

      <RuleNote
        text={homeConclusion(
          urgent,
          inventory,
          trouble,
          other.some((c) => c[1] > 0),
        )}
        items={[...urgent.flatMap((j) => j.findings), ...inventory, ...trouble]}
      />
      {[...priority, ...other].some((c) => c[1] > 0) && (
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
      </section>
    </main>
  )
}
