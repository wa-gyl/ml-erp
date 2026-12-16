import Link from "next/link"
import {usePathname} from "next/navigation"
import {useState} from "react"
import {stockViews} from "@/lib/operations"
import {brt} from "@/lib/demo"
import {Propose, useResource} from "@/components/operation-form"

type Balance={available:number;transit:number}
type Position=Balance & {id:number;sku:string;warehouse:string;safety:number;target:number|null;risk:boolean;mapped:boolean}
type Room={rows:Position[];total:number;transit:number;low:number;missing:number;ledger:{
  id:number;subject:string;at:string;actor:string;before:Balance;after:Balance;delta:number
}[]}
type Dashboard={stale:boolean;sources:Record<string,{time:string|null;failures:number;error:string|null}>;rows:{
  sku:string;item:string|null;wms_sku:string|null;quantity:number|null;available:number|null;target:number|null
  issues:string[];manual:boolean;target_id:number|null
}[]}

export default function LocalInventory(){
  const path=usePathname()
  return <main className="desk">
    <div className="title6"><h1>库存管理</h1><small>本地运营库 · 在途不计入可售</small></div>
    <div className="row6 mb-3">{stockViews.map(([name,url])=><Link className={"btn6 "+(url===path?"blue6":"")} key={url} href={url}>{name}</Link>)}</div>
    {path==="/inventory/sync"?<Sync/>:<Balances key={path} path={path}/>}
  </main>
}

function Balances({path}:{path:string}){
  const {data,loading}=useResource<Room>("ops/stock-room")
  const [search,find]=useState("")
  const [warehouse,filter]=useState("")
  const [low,limit]=useState(()=>new URLSearchParams(location.search).get("risk")==="low")
  const [id,select]=useState<number>()
  const ledger=path.endsWith("/ledger"), count=path.endsWith("/count")
  if(!data) return loading
  const matches=(text:string)=>text.toLowerCase().includes(search.trim().toLowerCase())
  const rows=data.rows.filter(r=>matches(r.sku)&&(!warehouse||warehouse===r.warehouse)&&(!low||r.risk))
  const selected=rows.find(r=>r.id===id)??rows[0]
  const history=data.ledger.filter(r=>matches(r.subject))
  return <>
    {path.endsWith("/overview")&&<section className="box6 cap6 flex justify-between">
      {Object.entries({"可用总量":data.total,"在途":data.transit,"低库存 / 缺货仓位":data.low,"未映射仓位":data.missing}).map(([k,v])=>
        <div className="px-5" key={k}><small>{k}</small><strong className="text-xl tabular-nums">{v}</strong></div>)}
    </section>}
    <section className="box6 scroll6">
      <div className="cap6 row6"><input placeholder="搜索 SKU" value={search} onChange={e=>find(e.target.value)}/>
        {!ledger&&<><select value={warehouse} onChange={e=>filter(e.target.value)}><option value="">全部仓库</option>
          {Array.from(new Set(data.rows.map(r=>r.warehouse))).map(w=><option key={w}>{w}</option>)}</select>
          <button className="btn6" aria-pressed={low} onClick={()=>limit(!low)}>只看缺货 / 低库存</button></>}
        <small className="push6">{ledger?"仅记录已批准的盘点":"按 SKU 和仓库查看"}</small>
      </div>
      {ledger?<table><thead><tr>{["巴西时间","SKU · 仓库","可用变化","差额","在途变化","审批人","单号"].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{history.map(r=><tr key={r.id}><td>{brt(Date.parse(r.at))}</td><td>{r.subject}</td><td>{r.before.available} → {r.after.available}</td>
          <td>{r.delta}</td><td>{r.before.transit} → {r.after.transit}</td><td>{r.actor}</td><td>#{r.id}</td></tr>)}</tbody></table>:
        <table className="nums6"><thead><tr>{["SKU","仓库","可用","在途","安全库存","目标挂载","库存状态",...(count?["操作"]:[])].map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map(r=><tr key={r.id} className={count&&selected===r?"bg-blue-50":""}><td>{r.sku}</td><td>{r.warehouse}</td><td>{r.available}</td><td>{r.transit}</td><td>{r.safety}</td>
            <td>{r.mapped?r.target??"接口未接入":"未映射"}</td><td>{r.risk?<span className="pill6 red6">{r.available?"低库存":"缺货"}</span>:"正常"}</td>
            {count&&<td><button className="link6" onClick={()=>select(r.id)}>盘点</button></td>}</tr>)}</tbody></table>}
      {!(ledger?history:rows).length&&<p className="empty6">暂无匹配记录</p>}
    </section>
    {count&&selected&&<Count key={selected.id} row={selected}/>}
  </>
}

function Count({row}:{row:Position}){
  const [available,set]=useState(String(row.available))
  const [transit,move]=useState(String(row.transit))
  return <section className="box6 cap6"><h2>实盘数量 · {row.sku} · {row.warehouse}</h2>
    <div className="row6 mt-3"><label>可用 <input type="number" min="0" value={available} onChange={e=>set(e.target.value)}/></label>
      <label>在途 <input type="number" min="0" value={transit} onChange={e=>move(e.target.value)}/></label>
      {available&&transit&&<Propose path={"ops/inventory/"+row.id} method="PUT" body={{available:Number(available),transit:Number(transit)}} label="提交盘点"/>}
    </div></section>
}

function Sync(){
  const {data,loading}=useResource<Dashboard>("inventory")
  if(!data) return loading
  return <>
    <div className="grid grid-cols-2 gap-3">{Object.entries(data.sources).map(([key,s])=>
      <section className="box6 cap6" key={key}><h2>{key==="platform"?"Mercado Livre":"海外仓 WMS"} · 本地模拟</h2>
        <small className="my-2">{s.time?"最近同步 "+brt(Date.parse(s.time)):"尚未同步"} {s.error&&"同步失败 · "+s.failures+" 次"}</small>
        <Propose path={"inventory/sync/"+key} body={{}} label={"申请同步"+(key==="platform"?"平台":"海外仓")}/>
      </section>)}</div>
    <section className="box6 scroll6"><h2 className="cap6">双源快照 <small>{data.stale?"请先同步双源，过期快照不可推送":"仅推送到本地模拟平台"}</small></h2>
      <table><thead><tr>{["SKU","平台链接","仓库 SKU","平台数量","WMS 可用","目标挂载","异常 / 操作"].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{data.rows.map((r,i)=><tr key={i}><td>{r.sku}</td><td>{r.item??"—"}</td><td>{r.wms_sku??"—"}</td><td>{r.quantity??"—"}</td>
          <td>{r.available??"—"}</td><td>{r.target??"—"}</td><td><span className="red6">{r.issues.join(" · ")}</span>
          {r.target_id&&<Propose path={"inventory/targets/"+r.target_id+"/approve"} body={{manual_confirmed:r.manual}} label={r.manual?"确认人工改动并申请推送":"申请推送"}/>}</td></tr>)}</tbody></table>
    </section>
  </>
}
