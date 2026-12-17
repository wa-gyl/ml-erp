"use client"
import Ledger from "@/components/ledger"
import { useOperations } from "@/components/local-operations"
import { FormEvent, useState } from "react"
import { Download, Plus, CalendarDays, Warehouse } from "lucide-react"
import { Modal, money } from "@/components/ops"
import { useLocal } from "@/lib/local"
import { dateAt, sum } from "@/lib/bi"
import mock from "@/mocks/finance.json"
import "./finance.css"
import {Profit,ProfitData} from "./profit"
import {shift} from "./period"
import {day} from "@/lib/bi"

type Entry = { date: string; category: string; cents: number; warehouse: string; note: string }
const brl = (n: number) => money(n / 100)
const percent = (n: number, total: number) => (total ? ((n * 100) / total).toFixed(2) + "%" : "—")
export default function Finance({ profit }: { profit: boolean }) {
  return useOperations() ? <Ledger book={profit ? "profit" : "full"} /> : <DemoFinance profit={profit} />
}

function DemoFinance({profit}: {profit: boolean}) {
  const types = profit ? mock.profit : mock.fees
  const [start, from] = useState(dateAt(-6)),
    [end, to] = useState(dateAt())
  const [type, filter] = useState("")
  const [open, edit] = useState(false)
  const [saved, save] = useLocal<Entry[]>(profit ? "bi.profit" : "bi.full", [])
  const title = profit ? "登记收入/成本" : "登记费用"
  const base: Entry[] = profit
    ? mock.daily.flatMap((values, d) =>
        values.map((cents, i) => ({
          date: dateAt(-d),
          category: types[i],
          cents,
          warehouse: "",
          note: "每日汇总",
        })),
      )
    : mock.entries.map(([d, i, w, cents]) => ({
        date: dateAt(-d),
        category: types[i],
        cents,
        warehouse: mock.warehouses[w],
        note: "月度结算",
      }))
  const rows = [...saved, ...base]
    .filter((r) => (!start || r.date >= start) && (!end || r.date <= end) && (!type || r.category === type))
    .sort((a, b) => b.date.localeCompare(a.date))
  const totals = types.map((t) => sum(rows.filter((x) => x.category === t).map((r) => r.cents)))
  const revenue = totals[0],
    cost = sum(totals.slice(1)),
    net = revenue - cost
  const summaries = [["合计", brl(sum(totals))], ...types.map((t, i) => [t, brl(totals[i])])]
  function demoReport():ProfitData|null {
    if(!rows.length)return null
    const first=start||rows[rows.length-1].date,last=end||rows[0].date
    const prior=shift(first,-((Date.parse(last)-Date.parse(first))/day+1))
    const facts=[...saved,...base].filter(r=>r.date>=prior&&r.date<=last)
    function summarize(items:Entry[]){
      const sales=items.filter(r=>r.category==="销售额")
      const income=sum(sales.map(r=>r.cents)), costs=sum(items.map(r=>r.cents))-income
      return {"销售额":sales.length?String(income/100):null,"净利润":sales.length?String((income-costs)/100):null,
      "净利率":income?percent(income-costs,income):null,"总成本及退款":String(costs/100)}
    }
    const costs=Object.fromEntries([["采购与头程","采购成本","头程"],["履约配送","尾程","打包"],["平台与广告","平台佣金","广告"],["退款","退款"]].map(([label,...keys])=>{
      const entries=rows.filter(r=>keys.includes(r.category))
      return [label,entries.length?String(sum(entries.map(r=>r.cents))/100):null]
    }))
    return {start:first,end:last,current:summarize(rows),previous:summarize(facts.filter(r=>r.date<first)),costs,
    daily:Object.fromEntries(Array.from(new Set(facts.map(r=>r.date))).map(d=>[d,summarize(facts.filter(r=>r.date===d))]))}
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const value = (key: string) => String(form.get(key) || "").trim()
    const date = value("date"),
      category = value("category")
    save([
      {
        date,
        category,
        cents: Math.round(Number(value("amount")) * 100),
        warehouse: value("warehouse"),
        note: value("note"),
      },
      ...saved,
    ])
    if (start && date < start) from(date)
    if (end && date > end) to(date)
    if (type && type !== category) filter("")
    edit(false)
  }
  function download() {
    const data = [
      ["开始日期", "结束日期", "利润项目", "金额 (BRL)", "占销售额"],
      ...[...types, "净利润"].map((t, i) => {
        const amount = totals[i] ?? net
        return [start, end, t, (amount / 100).toFixed(2), percent(amount, revenue)]
      }),
      [start, end, "净利率", "", percent(net, revenue)],
    ]
    const url = URL.createObjectURL(
      new Blob(["\ufeff" + data.map((row) => row.join(",")).join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
    )
    const link = document.createElement("a")
    link.href = url
    link.download = "利润分析-" + start + "-" + end + ".csv"
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <main className="finance">
      <header>
        <h1>{profit ? "利润分析" : "FULL仓费用"}</h1>
        <small>HLSBRASIL　/　模拟账本 · BRL</small>
        {profit && (
          <button onClick={download} disabled={!rows.length}>
            <Download size={15} />
            导出
          </button>
        )}
        <button className="finAdd" onClick={() => edit(true)}>
          <Plus size={15} />
          {title}
        </button>
      </header>
      <div className="finFilter">
        <CalendarDays size={16} />
        统计日期
        <input
          type="date"
          aria-label="开始日期"
          value={start}
          onChange={(e) => from(e.target.value)}
        /> 至 <input aria-label="结束日期" type="date" value={end} onChange={(e) => to(e.target.value)} />
        {!profit && (
          <select aria-label="费用筛选" value={type} onChange={(e) => filter(e.target.value)}>
            <option value="">全部费用类型</option>
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        )}
        <button
          onClick={() => {
            from(dateAt(-6))
            to(dateAt())
            filter("")
          }}
        >
          近 7 天
        </button>
        <button
          onClick={() => {
            from("")
            to("")
            filter("")
          }}
        >
          全部
        </button>
        {start && end && start > end && <span role="alert">开始日期不能晚于结束日期</span>}
      </div>
      {profit?<Profit data={demoReport()}/>:(      <div className="finSummary">
        {summaries.map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <b>{value}</b>
          </div>
        ))}
      </div>
)}
      <details open={!profit}><summary hidden={!profit}>收入与成本明细 · {rows.length} 笔</summary>
      <section>
        <h2>
          <Warehouse size={16} />
          {profit ? "收入与成本明细" : "费用明细"}
          <small>共 {rows.length} 笔</small>
        </h2>
        <table>
          <thead>
            <tr>
              <th>日期</th>
              <th>{profit ? "利润项目" : "费用类型"}</th>
              <th>金额 (BRL)</th>
              {!profit && <th>仓库</th>}
              <th>备注</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{r.date}</td>
                <td>{r.category}</td>
                <td>{brl(r.cents)}</td>
                {!profit && <td>{r.warehouse}</td>}
                <td>{r.note || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p>当前筛选条件下暂无明细</p>}
      </section>
      </details>
      {open && (
        <Modal title={title} close={() => edit(false)}>
          <form onSubmit={submit}>
            <label>
              {profit ? "利润项目" : "费用类型"}
              <select name="category">
                {types.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              登记日期
              <input required type="date" name="date" defaultValue={dateAt()} />
            </label>
            <label>
              金额
              <input
                required
                name="amount"
                type="number"
                placeholder="0.00"
                min="0.01"
                max="9999999999.99"
                step="0.01"
              />
            </label>
            <label>
              币种
              <input readOnly value="BRL" />
            </label>
            {!profit && (
              <label className="finWide">
                仓库
                <select name="warehouse">
                  {mock.warehouses.map((w) => (
                    <option key={w}>{w}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="finWide">
              备注
              <textarea name="note" maxLength={120} placeholder="选填，最多 120 字" />
            </label>
            <footer className="finWide">
              <small>仅保存在当前浏览器</small>
              <button type="button" onClick={() => edit(false)}>
                取消
              </button>
              <button className="finAdd">保存</button>
            </footer>
          </form>
        </Modal>
      )}
    </main>
  )
}
