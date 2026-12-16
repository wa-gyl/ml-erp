import {useState} from "react"
import {Propose, useResource} from "@/components/operation-form"
import {brt} from "@/lib/demo"

type Pair = {
  id:number; sku:string; name:string; warehouse:string; item:string|null; variant:string|null
  unit:string|null; source:string|null; claimed:string|null; state:string; synced:string|null
}

export default function LocalMapping(){
  const {data,loading}=useResource<Pair[]>("ops/mappings")
  const [search,find]=useState("")
  const [state,filter]=useState("")
  const [id,select]=useState<number>()
  if(!data) return loading
  const rows=data.filter(r=>(!state||r.state===state)&&[r.name,r.sku,r.item,r.unit,r.source,r.warehouse,r.claimed]
    .join(" ").toLowerCase().includes(search.trim().toLowerCase()))
  const selected=rows.find(r=>r.id===id)
  return <main className="desk">
    <div className="title6"><h1>配对管理</h1><small>本店链接与海外仓 · 未配对不推送</small></div>
    <section className="box6 scroll6">
      <div className="row6 cap6">
        <input className="w-64" placeholder="搜索 SKU、链接或仓库" value={search} onChange={e=>find(e.target.value)}/>
        <select aria-label="配对状态" value={state} onChange={e=>filter(e.target.value)}>
          <option value="">全部状态</option>{["未映射","冲突","已配对"].map(s=><option key={s}>{s}</option>)}
        </select>
        <small className="push6">共 {rows.length} 个仓位</small>
      </div>
      <table><thead><tr>{["商品 / SKU","平台链接 · 变体","仓库 SKU","仓库来源","状态","WMS 同步","操作"].map(s=><th key={s}>{s}</th>)}</tr></thead>
        <tbody>{rows.map(r=><tr key={r.id} className={selected===r?"bg-blue-50":""}>
          <td>{r.name}<small>{r.sku}</small></td><td>{r.item??"缺少链接"}<small>{r.variant}</small></td>
          <td>{r.unit??"—"}{r.claimed&&<small className="red6">冲突值 {r.claimed}</small>}</td>
          <td>{r.warehouse}</td><td><span className={"pill6 "+(r.unit?"green6":r.claimed?"red6":"orange6")}>{r.state}</span></td>
          <td>{r.synced?brt(Date.parse(r.synced)):"—"}</td>
          <td>{r.item&&r.source?<button className="link6" onClick={()=>select(r.id)}>{r.unit?"解除配对":r.claimed?"处理冲突":"去配对"}</button>:<small>需补来源</small>}</td>
        </tr>)}</tbody></table>
      {!rows.length&&<div className="empty6">暂无匹配记录</div>}
    </section>
    {selected&&<Confirm key={selected.id} row={selected}/>}
  </main>
}

function Confirm({row:r}:{row:Pair}){
  const [id]=useState(()=>crypto.randomUUID())
  return <section className="box6 cap6 space-y-2">
    <h2>{r.unit?"解除当前配对":"核对仓库来源"} · {r.sku}</h2>
    <p>{r.item} / {r.variant}　→　{r.warehouse} · {r.unit??r.source}</p>
    <small>审批后生效。配对变更后需重新同步平台与海外仓。</small>
    <Propose path={"ops/mappings/"+r.id} method="PUT" body={{unit:r.unit?null:r.source,request_id:id}} label={r.unit?"提交解除审批":"提交配对审批"}/>
  </section>
}
