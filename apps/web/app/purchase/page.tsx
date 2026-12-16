"use client"
import Ledger from "@/components/ledger"
import { useOperations } from "@/components/local-operations"
import { useState } from "react"
import { Page, Empty } from "@/components/panel"
import { SearchBox, money, Tabs } from "@/components/ops"
import { readMock } from "@/lib/adapter"

export default function Purchase() {
  return useOperations() ? <Ledger book="purchase" /> : <DemoPurchase />
}

function DemoPurchase() {
  const [current, set] = useState("全部"),
    [filter, search] = useState("")
  const rows = readMock("purchase").filter(
    (r) =>
      (current === "全部" || r.state === current) &&
      (r.id + r.supplier).toLowerCase().includes(filter.trim().toLowerCase()),
  )
  return (
    <Page title="采购单列表">
      <Tabs items={["全部", "待下单", "已下单", "在途", "已到仓"]} current={current} set={set} />
      <section className="panel">
        <div className="tools">
          <SearchBox label="搜索采购单号或供应商" value={filter} set={search} />
          <span className="muted ml-auto">共 {rows.length} 张采购单</span>
        </div>
        <table className="gridtable purchases">
          <thead>
            <tr>
              {["采购单号", "供应商", "SKU 数", "总金额", "状态", "入库进度"].map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const percent = Math.round((r.received / r.units) * 100)
              return (
                <tr key={r.id}>
                  <td>
                    <b>{r.id}</b>
                    <small>{r.date}</small>
                  </td>
                  <td>{r.supplier}</td>
                  <td>{r.count}</td>
                  <td>
                    <b>{money(r.total)}</b>
                  </td>
                  <td>
                    <span
                      className={
                        "badge " + ({ 在途: "amber", 待下单: "gray", 已下单: "blue" }[r.state] || "")
                      }
                    >
                      {r.state}
                    </span>
                  </td>
                  <td>
                    <div className="receipt">
                      <span>
                        {r.received} / {r.units} 件
                      </span>
                      <b>{percent}%</b>
                    </div>
                    <div className="progress">
                      <div
                        style={{
                          width: percent + "%",
                          background: percent === 100 ? "var(--green)" : undefined,
                        }}
                      />
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!rows.length && <Empty label="暂无采购单" />}
      </section>
    </Page>
  )
}
