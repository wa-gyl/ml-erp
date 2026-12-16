import Link from "next/link"
import {useState} from "react"
import {Propose, useResource} from "@/components/operation-form"
import {message, request} from "@/components/local-operations"

type Cost = {purchase_cny:string; weight_kg:string; carton:{package_cm:string[]; carton_cm:string[]; units:number; usd_per_cbm:string}}
type Quote = {price_brl:string; fixed_brl:string; packing_brl:string; delivery_brl:string; profit_brl:string; margin_pct:string}
type Product = {id:number; ncm:string|null; ncm_review:string|null; sku:string; name:string; cost:Cost|null; quote:Quote|null; error:string|null}

export default function LocalPricing(){
  const {data,loading}=useResource<Product[]>("skus/catalog")
  const [search,find]=useState("")
  const [id,select]=useState<number>()
  if(!data) return loading
  const rows=data.filter(p=>(p.sku+p.name).toLowerCase().includes(search.trim().toLowerCase()))
  const current=rows.find(p=>p.id===id) ?? rows[0]
  return <main className="desk">
    <div className="title6"><h1>商品与定价</h1><small>已批准成本 · 默认目标净利率 15%</small>
      <Link className="link6" href="/tax/pending">复核 NCM</Link>
      <input className="push6" placeholder="搜索 SKU 或名称" value={search} onChange={e=>find(e.target.value)}/></div>
    {!current ? <div className="empty6">暂无匹配商品</div> :
    <div className="grid grid-cols-[minmax(0,1fr)_365px] gap-3 items-start">
      <section className="box6 scroll6"><table className="nums6"><thead><tr><th>商品 / SKU</th><th>采购 CNY</th><th>建议价 R$</th><th>净利率</th></tr></thead>
        <tbody>{rows.map(p=><tr key={p.id} onClick={()=>select(p.id)} className={p===current?"bg-blue-50 cursor-pointer":"cursor-pointer"}>
          <td><button className="link6">{p.name}</button><small>{p.sku} · {p.ncm?"NCM "+p.ncm:p.ncm_review??"待确认"}</small></td><td>{p.cost?.purchase_cny??"待录入"}</td>
          <td>{p.quote?.price_brl??p.error??"—"}</td><td>{p.quote?p.quote.margin_pct+"%":"—"}</td>
        </tr>)}</tbody></table></section>
      <Calculator key={current.id} product={current}/>
    </div>}
  </main>
}

function Calculator({product:p}:{product:Product}){
  const [cost,set]=useState<Cost>(p.cost??{purchase_cny:"",weight_kg:"",carton:{package_cm:["","",""],carton_cm:["","",""],units:1,usd_per_cbm:""}})
  const [margin,target]=useState("15")
  const [acos,ads]=useState("15")
  const [result,show]=useState(p.quote)
  const [error,warn]=useState(p.error)
  const [busy,wait]=useState(false)
  const path="skus/"+p.id
  const carton=cost.carton
  function field(label:string,value:string|number,update:(s:string)=>void){
    return <label className="block text-xs">{label}<input className="block w-full mt-1" type="number" step="any" value={value} onChange={e=>{show(null);warn(null);update(e.target.value)}}/></label>
  }
  return <section className="box6 cap6 space-y-3">
    <h2>定价试算器 <small className="push6">{p.sku}</small></h2>
    <fieldset disabled={busy} className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {field("采购成本 CNY",cost.purchase_cny,v=>set({...cost,purchase_cny:v}))}
        {field("包装重量 kg",cost.weight_kg,v=>set({...cost,weight_kg:v}))}
        {field("装箱件数",carton.units,v=>set({...cost,carton:{...carton,units:Number(v)}}))}
        {field("海运 USD/m³",carton.usd_per_cbm,v=>set({...cost,carton:{...carton,usd_per_cbm:v}}))}
      </div>
      {(["package_cm","carton_cm"] as const).map((key,i)=><div className="grid grid-cols-3 gap-2" key={key}>
        {carton[key].map((n,j)=><div key={j}>{field((i?"外箱":"包装")+"长宽高"[j]+" cm",n,v=>set({...cost,carton:{...carton,[key]:carton[key].map((x,k)=>k===j?v:x)}}))}</div>)}
      </div>)}
      <div className="grid grid-cols-2 gap-2">{field("目标净利率 %",margin,target)}{field("广告 ACOS %",acos,ads)}</div>
      <button className="btn6" onClick={async()=>{
        wait(true);warn(null)
        try{show(await request<Quote>(path+"/preview",{cost,target:{margin:Number(margin)/100,acos:Number(acos)/100}}))}
        catch(e){warn(message(e));show(null)}finally{wait(false)}
      }}>重新试算</button>
    </fieldset>
    {error && <p role="alert" className="red6">{error}</p>}
    {result && <div className="bg-slate-50 p-3 space-y-1">
      <small>打包 {result.packing_brl}　尾程 {result.delivery_brl}　固定成本 {result.fixed_brl}</small>
      <h2>建议挂牌价 R$ {result.price_brl}</h2>净利 R$ {result.profit_brl} · {result.margin_pct}%
    </div>}
    <small>仅保存成本，试算比例不写入商品。</small>
    <Propose path={path+"/costs"} body={cost} label="提交成本审批"/>
  </section>
}
