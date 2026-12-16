import {useState} from "react"
import {Propose, useResource} from "@/components/operation-form"
import {detect, translate} from "@/lib/translation_adapter"
import support from "@/mocks/support.json"

type Ticket={id:number; order_id:number; category:string; state:string; message:string; translation:string; note:string|null}
type Order={id:number; number:string; buyer:string; sku_id:number; variant:string; city:string; price:string}
const states=["待处理","处理中","已完成","超时"]

export default function LocalAftersales(){
  const tickets=useResource<Ticket[]>("ops/tickets")
  const orders=useResource<Order[]>("ops/orders")
  const products=useResource<{id:number;sku_code:string;name:string}[]>("skus")
  const params=new URLSearchParams(location.search)
  const [filter,set]=useState(params.get("risk")==="late"?"超时":"全部")
  const [search,find]=useState(params.get("order")??"")
  const [id,select]=useState<number>()
  if(!tickets.data)return tickets.loading
  if(!orders.data)return orders.loading
  if(!products.data)return products.loading
  const rows=tickets.data.map(t=>{
    const order=orders.data?.find(o=>o.id===t.order_id)
    const product=products.data?.find(p=>p.id===order?.sku_id)
    return {t,order,product}
  }).filter(({t,order,product})=>(filter==="全部"||t.state===filter)&&
    [order?.buyer,order?.number,product?.sku_code].some(v=>v?.toLowerCase().includes(search.toLowerCase())))
  const current=rows.find(r=>r.t.id===id)??rows[0]
  return <main className="desk">
    <div className="title6"><h1>售后消息</h1><small>本地工单 · 回复仅可预览</small>
      <input className="push6" value={search} placeholder="买家 / 订单号 / SKU" onChange={e=>find(e.target.value)}/></div>
    <div className="box6 tabs6">{["全部",...states].map(s=><button key={s} aria-pressed={s===filter} onClick={()=>set(s)}>{s}</button>)}</div>
    {!current?<div className="empty6">暂无匹配工单</div>:<div className="grid grid-cols-[330px_1fr] gap-3 items-start">
      <div className="box6 overflow-hidden">{rows.map(({t,order,product})=><button key={t.id} onClick={()=>select(t.id)}
        className={"block w-full text-left cap6 border-b hover:bg-blue-50 "+(current.t===t?"bg-blue-50":"")}>
        <span className="row6"><b>{order?.buyer}</b><span className={"push6 pill6 "+(t.state==="超时"?"red6":"")}>{t.state}</span></span>
        {t.category}<small>{order?.number} · {product?.sku_code}</small></button>)}</div>
      <div><div className="box6 cap6"><h2>{current.product?.name} · {current.order?.variant}</h2>
        <small>#{current.order?.number}　{current.order?.buyer} · {current.order?.city}　单价 R$ {current.order?.price}</small></div>
        <Detail key={current.t.id} ticket={current.t}/></div>
    </div>}
  </main>
}

function Detail({ticket:t}:{ticket:Ticket}){
  const [state,set]=useState(t.state)
  const [note,edit]=useState(t.note??"")
  const [draft,write]=useState(support.templates[0][1])
  const from=detect(draft),to=from==="zh-CN"?"pt-BR":"zh-CN"
  return <>
    <section className="box6 cap6 space-y-3">
      <h2>{t.category} <span className="pill6">{t.state}</span></h2>
      <div className="border-l-2 border-blue-400 bg-slate-50 p-3"><p>pt-BR　{t.message}</p>
        <p>zh-CN　{translate(t.message,"pt-BR","zh-CN")??"离线词库暂无译文"}</p></div>
      <p>诉求摘要　{t.translation}</p>
      <label>工单状态　<select value={state} onChange={e=>set(e.target.value)}>{states.map(s=><option key={s}>{s}</option>)}</select></label>
      <textarea className="w-full block" maxLength={2000} value={note} placeholder="内部备注" onChange={e=>edit(e.target.value)}/>
      <Propose method="PATCH" path={"ops/tickets/"+t.id} body={{state,note}} label="提交工单审批"/>
    </section>
    <section className="box6 cap6 space-y-2">
      <div className="row6"><h2>离线翻译预览</h2>{support.templates.map(([name,text])=>
        <button key={name} className="btn6" onClick={()=>write(text)}>{name}</button>)}</div>
      <textarea className="block w-full" aria-label="翻译原文" value={draft} onChange={e=>write(e.target.value)}/>
      <p><span className="pill6">{from} → {to}</span>　{draft.trim()&&(translate(draft,from,to)??"离线词库暂无译文，请使用快捷模板。")}</p>
    </section>
  </>
}
