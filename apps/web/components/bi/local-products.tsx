import Image from "next/image"
import {useState} from "react"
import {Drawer} from "@/components/panel"
import {Propose, useResource} from "@/components/operation-form"
import {Spark} from "./chart"
import {dateAt} from "@/lib/bi"

type Fact = {day:string; qty:number; sales:string; price:string|null; visits:number}
type Product = Partial<Fact> & {
  id:number; sku:string; name:string; photo:number|null; item:string|null; variant:string|null
  state:string|null; ncm:string|null; history:Fact[]
}
type Result = {
  day:string; count:number; active:number; rows:Product[]; current:Fact & {covered:number}
  previous:Fact; bands:Record<string,number>
}
const missing="接口未接入"
const fields = {price:"均价 R$",qty:"销量",sales:"销售额 R$",visits:"访问数",state:"销售状态",ncm:"NCM"}
type Field=keyof typeof fields
const metrics=Object.keys(fields) as Field[]

function download(result:Result, visible:Field[]){
  const lines=[["日期","SKU","商品名称","平台链接","变体",...visible.map(k=>fields[k])],
    ...result.rows.map(r=>[result.day,r.sku,r.name,r.item,r.variant,...visible.map(k=>r[k])])]
  const csv=lines.map(row=>row.map(x=>{
    const text=String(x??missing).replace(/"/g,'""')
    return '"'+(/^[=+@-]/.test(text)?"'":"")+text+'"'
  }).join(",")).join("\r\n")
  const link=document.createElement("a")
  link.href=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}))
  link.download="商品分析-"+result.day+".csv"
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}

export default function LocalProducts(){
  const [query,apply]=useState("")
  return <main className="desk productReport">
    <div className="title6"><h1>商品分析</h1><small>按 SKU · 巴西日期 · BRL</small></div>
    <form className="row6 box6 cap6" onSubmit={e=>{
      e.preventDefault()
      const params=new URLSearchParams()
      new FormData(e.currentTarget).forEach((v,k)=>{if(v)params.set(k,String(v))})
      apply(params.toString())
    }}>
      <input aria-label="统计日期" type="date" name="day" required defaultValue={dateAt()}/>
      <input className="w-60" name="search" placeholder="SKU、商品名称、平台链接"/>
      销量 <input className="w-20" name="minimum" aria-label="最低销量" type="number" min="0"/> 至
      <input className="w-20" name="maximum" aria-label="最高销量" type="number" min="0"/>
      <button className="btn6 blue6">查询</button>
    </form>
    <Report key={query} path={"ops/products?"+query}/>
  </main>
}

function Report({path}:{path:string}){
  const {data,loading}=useResource<Result>(path)
  const [selected,open]=useState<Product>()
  const [custom,toggle]=useState(false)
  const [hidden,hide]=useState<Field[]>(["ncm"])
  const [page,go]=useState(0)
  if(!data)return loading
  const current=data.current,prev=data.previous
  const visible=metrics.filter(k=>!hidden.includes(k))
  const overview=[
    ["商品数",data.count],["当前在售",data.active],["成交均价 R$",current.price,prev.price],
    ["访问数",current.visits,prev.visits],["销量",current.qty,prev.qty],["销售额 R$",current.sales,prev.sales],
    ["退货数",null],
  ]
  return <>
    <div className="productStats mb-3">{overview.map(([label,value,prior])=>
      <div key={label}>{label}<strong>{value??"—"}</strong>
        <small>{value==null?missing:prior==null?"":("前日 "+prior)}</small></div>)}</div>
    <section className="box6 priceBands">
      <h2>成交均价分布 <small>{data.day} · 日报覆盖 {current.covered} / {data.count} 个 SKU，缺失或重复来源不计入汇总</small></h2>
      {Object.entries(data.bands).map(([name,n])=><div key={name}><span>{name}</span>
        <div><i style={{width:n/Math.max(...Object.values(data.bands))*100+"%"}}/></div><b>{n}</b><span>件商品</span></div>)}
    </section>
    <section className="box6 scroll6">
      <div className="row6 cap6"><h2>商品明细</h2><small>销售量含自然单 · 趋势为近 7 日销量</small>
        <button className="btn6 push6" onClick={()=>toggle(!custom)}>自定义指标</button>
        <button className="btn6" disabled={!data.count} onClick={()=>download(data,visible)}>导出明细</button></div>
      {custom&&<div className="row6 cap6">{metrics.map(k=><label key={k}>
        <input type="checkbox" checked={!hidden.includes(k)} onChange={e=>hide(e.target.checked?hidden.filter(i=>i!==k):[...hidden,k])}/> {fields[k]}</label>)}</div>}
      <table><thead><tr><th>商品名称 / SKU</th><th>平台链接 / 变体</th>
        {visible.map(k=><th key={k}>{fields[k]}</th>)}<th>7 日趋势</th><th>操作</th></tr></thead>
        <tbody>{data.rows.slice(page*10,page*10+10).map(r=><tr key={r.id}>
          <td><div className="row6">{r.photo!=null&&<Image unoptimized alt="" width={32} height={32} src={"/products/"+r.photo+".jpg"}/>}
            <div>{r.name}<small>{r.sku}</small></div></div></td>
          <td>{r.item??missing}<small>{r.variant}</small></td>
          {visible.map(k=><td key={k} className="tabular-nums">{r[k]??(k==="ncm"?"待确认":missing)}</td>)}
          <td>{r.history.length===7?<Spark points={r.history.map(h=>h.qty).reverse()}/>:"—"}</td>
          <td><button className="link6" onClick={()=>open(r)}>编辑 / 历史</button></td>
        </tr>)}</tbody></table>
      {!data.count?<p className="empty6">暂无匹配商品</p>:<div className="cap6 row6 justify-end">
        <button className="btn6" disabled={!page} onClick={()=>go(page-1)}>上一页</button>{page+1} / {Math.ceil(data.count/10)}
        <button className="btn6" disabled={(page+1)*10>=data.count} onClick={()=>go(page+1)}>下一页</button></div>}
    </section>
    {selected&&<Editor product={selected} close={()=>open(undefined)}/>}
  </>
}

function Editor({product:r,close}:{product:Product;close:()=>void}){
  const [name,edit]=useState(r.name)
  const [id]=useState(()=>crypto.randomUUID())
  return <Drawer title={"商品历史 · "+r.sku} close={close}>
    <div className="cap6 space-y-3"><h2>内部商品名称</h2>
      <input className="w-full" aria-label="商品名称" value={name} onChange={e=>edit(e.target.value)}/>
      <Propose path={"ops/products/"+r.id} method="PATCH" body={{name,request_id:id}} label="提交名称审批"/>
      <h2>近 7 日明细</h2>
      <table><thead><tr><th>日期</th><th>销量</th><th>销售额 R$</th><th>访问数</th></tr></thead>
        <tbody>{r.history.map(d=><tr key={d.day}><td>{d.day}</td><td>{d.qty}</td><td>{d.sales}</td><td>{d.visits}</td></tr>)}</tbody></table>
      {!r.history.length&&<p>{missing}</p>}
    </div>
  </Drawer>
}
