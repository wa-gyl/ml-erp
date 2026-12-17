"use client"
import { FormEvent, useState } from "react"
import Link from "next/link"
import {Profit,ProfitData} from "./bi/profit"
import { dateAt } from "@/lib/bi"
import { useResource } from "./operation-form"
import { useOperations } from "./local-operations"

const books = {
  purchase: ["采购单列表", "登记采购"],
  full: ["FULL 仓费用", "登记费用"],
  profit: ["利润分析", "登记收入/成本"],
}
type Book = keyof typeof books
type Entry = {
  id: number; day: string; amount: string; category: string; note: string; approval_id: number
  warehouse: string; number: string; supplier: string; sku_count: number
  units: number; received: number; state: string; progress: string
}
type Report = {
  profit:ProfitData|null; rows: Entry[]; summary: Record<string,string>; totals: Record<string,string>
  shares: Record<string,string>; categories: string[]; states: string[]
}

function download(data: Report, period: string) {
  const rows = [["项目","金额 BRL","占销售额"],
    ...Object.entries(data.totals).map(([name,amount])=>[name,amount,data.shares[name]]),
    ["净利润",data.summary["净利润"],data.summary["净利率"]]]
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob(["\ufeff"+rows.map(r=>r.join(",")).join("\r\n")], {type:"text/csv;charset=utf-8"}))
  link.download = "利润构成-"+period+".csv"
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}

export default function Ledger({book}:{book:Book}) {
  const [start,from]=useState("")
  const [end,to]=useState("")
  const [category,filter]=useState("")
  const query=new URLSearchParams()
  if(start) query.set("start",start)
  if(end) query.set("end",end)
  if(category) query.set("category",category)
  const path="ops/ledger/"+book+"?"+query
  return <main className="desk">
    <div className="title6"><h1>{books[book][0]}</h1><small>本地运营库 · BRL · 仅统计已批准记录</small></div>
    <section className="row6 box6 cap6">
      登记日期 <input aria-label="开始日期" type="date" value={start} onChange={e=>from(e.target.value)}/>
      至 <input aria-label="结束日期" type="date" value={end} onChange={e=>to(e.target.value)}/>
      <button className="btn6" onClick={()=>{from("");to("");filter("")}}>全部日期</button>
      <small className="push6">采购、仓费和利润独立记账</small>
    </section>
    <Records key={path} {...{path,book,category,filter}} period={(start||"起始")+"-"+(end||"至今")}/>
  </main>
}

function Records({path,book,category,filter,period}:{
  path:string; book:Book; category:string; filter:(v:string)=>void; period:string
}) {
  const {data,loading}=useResource<Report>(path)
  const [draft,edit]=useState<Entry|"new"|null>(null)
  const [search,find]=useState("")
  const [state,choose]=useState("")
  if(!data) return loading
  const purchase=book==="purchase", profit=book==="profit"
  const rows=data.rows.filter(r=>!purchase||((!state||r.state===state)&&(r.number+r.supplier).toLowerCase().includes(search.trim().toLowerCase())))
  return <>
    <section className="box6 cap6 row6">
      {profit?<h2>已批准收支</h2>:Object.entries(data.summary).map(([label,value])=><div key={label} className="pr-8">
        <small>{purchase?"期间采购总额":label}</small><b className="text-lg tabular-nums">{value}</b></div>)}
      {profit&&<button className="btn6 push6" disabled={!rows.length} onClick={()=>download(data,period)}>导出构成</button>}
      <button className={"btn6 blue6 "+(!profit?"push6":"")} onClick={()=>edit("new")}>＋ {books[book][1]}</button>
    </section>
    {draft&&<Editor key={draft==="new"?"new":draft.id} book={book} data={data} row={draft==="new"?undefined:draft} close={()=>edit(null)}/>}
    {profit&&<Profit data={data.profit}/>}
    {!purchase&&!profit&&<section className="box6 cap6">
      <h2>{profit?"利润构成":"按费用类型汇总"}</h2>
      <div className="flex justify-between pt-3">{Object.entries(data.totals).map(([k,v])=>
        <div key={k}><small>{k}</small><b className="tabular-nums">{v}</b></div>)}</div>
    </section>}
    <details className="box6 scroll6" open={!profit}>
      <summary hidden={!profit}>收入与成本明细 · {rows.length} 笔</summary>
      <div className="row6 cap6"><h2>登记明细</h2>
        {purchase&&<><input placeholder="搜索采购单号或供应商" value={search} onChange={e=>find(e.target.value)}/>
          <select aria-label="筛选状态" value={state} onChange={e=>choose(e.target.value)}><option value="">全部状态</option>
            {data.states.map(s=><option key={s}>{s}</option>)}</select></>}
        {book==="full"&&<select aria-label="费用筛选" value={category} onChange={e=>filter(e.target.value)}>
          <option value="">全部费用类型</option>{data.categories.map(k=><option key={k}>{k}</option>)}</select>}
        <small className="push6">共 {rows.length} 条</small></div>
      <table><thead><tr>{["日期",...(purchase?["采购单号 / 供应商","SKU 数"]:[]),"分类",...(book==="full"?["仓库"]:[]),
        "金额 BRL",...(purchase?["状态","累计入库"]:[]),"备注","审批单"].map(k=><th key={k}>{k}</th>)}</tr></thead>
        <tbody>{rows.map(r=><tr key={r.id}>
          <td>{r.day}</td>{purchase&&<><td>{r.number}<small>{r.supplier}</small></td><td>{r.sku_count}</td></>}
          <td>{r.category}</td>{book==="full"&&<td>{r.warehouse}</td>}
          <td className="font-mono text-right">{r.amount}</td>
          {purchase&&<><td><span className="pill6">{r.state}</span></td><td>{r.received} / {r.units} · {r.progress}
            {r.state!=="已到仓"&&<button className="link6 ml-2" onClick={()=>edit(r)}>更新进度</button>}</td></>}
          <td><div className="whitespace-normal max-w-xs break-all">{r.note||"—"}</div></td>
          <td><Link className="link6" href={"/approvals#approval-"+r.approval_id}>#{r.approval_id}</Link></td>
        </tr>)}</tbody></table>
      {!rows.length&&<div className="empty6">暂无匹配的已批准记录</div>}
    </details>
  </>
}

function Editor({book,data,row,close}:{book:Book;data:Report;row?:Entry;close:()=>void}){
  const api=useOperations()!
  const [requestId]=useState(()=>crypto.randomUUID())
  const [busy,wait]=useState(false)
  const [result,show]=useState<string>()
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const values=Object.fromEntries(new FormData(e.currentTarget))
    wait(true)
    const body=row?{state:values.state,received:Number(values.received)}:
      {book,...values,...(book==="purchase"?{sku_count:Number(values.sku_count),units:Number(values.units)}:{})}
    show(await api.propose(row?"ops/ledger/purchase/"+row.id:"ops/ledger",{...body,request_id:requestId},row?"PATCH":"POST"))
    wait(false)
  }
  const index=row?data.states.indexOf(row.state):0
  return <form className="box6 cap6" onSubmit={submit}>
    <h2>{row?"更新进度 · "+row.number:books[book][1]}<button type="button" className="btn6 push6" onClick={close}>关闭</button></h2>
    <fieldset disabled={busy||result===""} className="flex gap-3 flex-wrap my-3 items-end">
      {row?<><label>状态 <select name="state">{data.states.slice(Math.max(1,index),index+2).map(k=><option key={k}>{k}</option>)}</select></label>
        <label>累计入库 <input name="received" type="number" min={row.received} max={row.units} defaultValue={row.received} required/> / {row.units}</label></>:<>
        {book==="purchase"&&<><label>采购单号 <input name="number" required/></label><label>供应商 <input name="supplier" required/></label>
          <label>SKU 数 <input name="sku_count" className="w-20" type="number" min="1" required/></label>
          <label>总件数 <input name="units" className="w-24" type="number" min="1" required/></label></>}
        <label>分类 {book==="purchase"?<input name="category" required/>:<select name="category">{data.categories.map(k=><option key={k}>{k}</option>)}</select>}</label>
        {book==="full"&&<label>仓库 <input name="warehouse" required/></label>}
        <label>金额 R$ <input name="amount" type="number" className="w-32" step="0.01" min="0.01" required/></label>
        <label>日期 <input name="day" type="date" required defaultValue={dateAt()}/></label>
        <label>备注 <input name="note" maxLength={500}/></label>
      </>}
      <button className="btn6 blue6">提交审批</button>
    </fieldset>
    {result&&<p role="alert" className="red6">{result}</p>}
    {result===""&&<Link className="link6" href="/approvals">已提交 · 去审批中心</Link>}
  </form>
}
