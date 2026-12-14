"use client"
import { Filters } from "./tool-frame"
import { OrderTable } from "@/components/order-table"
import { useContext, useState } from "react"
import Link from "next/link"
import {
  ArrowDownRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  CircleAlert,
  CircleX,
  Link2Off,
  PackageX,
  RefreshCcw,
  ShoppingBag,
  Target,
  Wallet,
  ListChecks,
  TriangleAlert,
} from "lucide-react"
import { readMock } from "@/lib/adapter"
import { Page, Drawer } from "@/components/panel"

const kpis = [Wallet, ShoppingBag, Target, ChartNoAxesCombined]
const signs = [TriangleAlert, Link2Off, PackageX, RefreshCcw, CircleX, CircleAlert]
const { metrics, issues, tasks } = readMock("workbench")

function Trend({ points }: { points: number[] }) {
  const color = "var(--green)"
  const coords = points.map((value, i) => [i * 14 + 2, 47 - value])
  const path = coords
    .map(([x, y], i) => (i ? `C${x - 8} ${coords[i - 1][1]},${x - 6} ${y},${x} ${y}` : `M${x} ${y}`))
    .join(" ")
  return (
    <svg viewBox="0 0 218 51" preserveAspectRatio="none" className="trend" aria-hidden>
      <path d={path} stroke={color} strokeWidth="2" fill="none" />
      <circle cx="212" cy={coords[15][1]} r="3.6" fill={color} stroke="white" strokeWidth="1.4" />
    </svg>
  )
}

export default function Home() {
  const { period, search } = useContext(Filters)
  const [selected, select] = useState<string[]>()
  const [done, setDone] = useState([4])
  const [urgent, setUrgent] = useState(false)
  const matches = (row: string[]) => row.join(" ").toLowerCase().includes(search)
  const alerts = issues.slice(0, urgent ? 2 : issues.length).filter(matches)
  return (
    <Page title="工作台">
      <section className="metrics">
        {metrics.map((m, i) => {
          const Icon = kpis[i],
            delta = m.delta[period],
            Arrow = delta < 0 ? ArrowDownRight : ArrowUpRight
          return (
            <article className="panel kpi" key={m.name}>
              <div>
                <span>{m.name}</span>
                <Icon size={18} />
              </div>
              <strong>{m.values[period]}</strong>
              <p>
                <b className={delta < 0 ? "loss" : ""}>
                  <Arrow size={14} />
                  {Math.abs(delta)}%
                </b>
                环比
              </p>
              <Trend points={m.points.map((v, j) => (period ? v + Math.sin(period * j) * 6 : v))} />
            </article>
          )
        })}
      </section>
      <div className="columns">
        <section className="panel">
          <div className="sectionHead">
            <h2>
              <CircleAlert />
              异常列表 <em>{alerts.length}</em>
            </h2>
            <button className="textLink" onClick={() => setUrgent(!urgent)}>
              {urgent ? "显示全部" : "只看紧急"}
              <ChevronRight size={14} />
            </button>
          </div>
          {issues.slice(0, alerts.length).map((issue, i) => {
            const Icon = signs[i]
            return (
              <button key={issue[0]} className="issue" onClick={() => select(issue)}>
                <span className={"symbol tone" + i}>
                  <Icon size={17} />
                </span>
                <span className="issueName">{issue[0]}</span>
                <span className="ref">{issue[2]}</span>
                <span className="issueReason">{issue[1]}</span>
                <time>{issue[4]}</time>
                <ChevronRight size={15} />
              </button>
            )
          })}
        </section>
        <section className="panel todo">
          <div className="sectionHead">
            <h2>
              <ListChecks />
              今日待办
            </h2>
            <span>
              {done.length} / {tasks.length} 已完成
            </span>
          </div>
          <div className="progress">
            <div style={{ width: (done.length / tasks.length) * 100 + "%" }} />
          </div>
          {!tasks.some(matches) && <p className="noMatch">暂无匹配待办</p>}
          {tasks.map(
            ([title, tag, href], i) =>
              matches(tasks[i]) && (
                <div key={title} className="task">
                  <button
                    role="checkbox"
                    aria-checked={done.includes(i)}
                    onClick={() => setDone(done.includes(i) ? done.filter((d) => d !== i) : [...done, i])}
                  >
                    <span>{done.includes(i) && <Check size={13} />}</span>
                    <div>
                      <b>{title}</b>
                      <small>{tag}</small>
                    </div>
                  </button>
                  {href ? (
                    <Link href={href} aria-label={title}>
                      <ChevronRight size={16} />
                    </Link>
                  ) : (
                    <button aria-label="查看链接异常" onClick={() => select(issues[5])}>
                      <ChevronRight size={16} />
                    </button>
                  )}
                </div>
              ),
          )}
        </section>
      </div>
      <OrderTable preview />
      {selected && (
        <Drawer close={() => select(undefined)} title="异常详情">
          <div className="detail">
            <span className="badge amber">{selected[0]}</span>
            <h2>{selected[1]}</h2>
            <p>
              {selected[2]} · 今日 {selected[4]}
            </p>
            <p>{selected[3]}</p>
            <Link href="/inventory" className="primary">
              查看库存
            </Link>
          </div>
        </Drawer>
      )}
    </Page>
  )
}
