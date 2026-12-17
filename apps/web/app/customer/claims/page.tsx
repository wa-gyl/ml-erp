"use client"
import { useOperations } from "@/components/local-operations"
import Link from "next/link"
import { useState } from "react"
import products from "@/mocks/products.json"
import { usePeriod, Stats } from "@/components/bi/period"
import { useTickets } from "../records"

export default function Claims() {
  const api = useOperations()
  const period = usePeriod("投诉情况")
  const [status, set] = useState("全部")
  const tickets = useTickets().filter((t) => t.complaint && t.date >= period.from && t.date <= period.to)
  const states = ["全部", "待处理", "处理中", "超时", "已完成"]
  const rows = tickets.filter((t) => status === "全部" || t.state === status)
  return (
    <main className="desk">
      {period.picker}
      <Stats
        labels={["投诉总数", ...states.slice(1)]}
        values={[tickets.length, ...states.slice(1).map((s) => tickets.filter((t) => t.state === s).length)]}
      />
      <section className="box6">
        <div className="row6 cap6">
          <h2>投诉工单</h2>
          {states.map((s) => (
            <button className="btn6" aria-pressed={status === s} key={s} onClick={() => set(s)}>
              {s}
            </button>
          ))}
        </div>
        <table>
          <thead>
            <tr>
              {["时间", "投诉类型", "买家 / 订单", "关联商品", "买家诉求", "状态", "操作"].map((l) => (
                <th key={l}>{l}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td>
                  {t.date}
                  <small>{t.time}</small>
                </td>
                <td>{t.type}</td>
                <td>
                  {t.name}
                  <small>{t.id}</small>
                </td>
                <td>
                  {products[t.product].name}
                  <small>{products[t.product].sku}</small>
                </td>
                <td>{t.request}</td>
                <td>
                  <span className={"pill6 " + (t.state === "超时" ? "red6" : "")}>{t.state}</span>
                </td>
                <td>
                  {api ? (
                    <small>演示工单</small>
                  ) : (
                    <Link className="link6" href={"/aftersales?order=" + t.id}>
                      查看工单
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="empty6">暂无匹配投诉</p>}
      </section>
    </main>
  )
}
