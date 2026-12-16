import Link from "next/link"
import {useState} from "react"
import {useOperations} from "@/components/local-operations"
import {useResource} from "@/components/operation-form"

type Task={sku_id:number;sku:string;title:string;status:string;missing:string[]
  candidates:{ncm:string;desc:string;confidence:number;reason:string}[]}

export default function LocalPending(){
  const {data,loading}=useResource<Task[]>("tax/pending")
  const [search,find]=useState("")
  if(!data) return loading
  const rows=data.filter(r=>(r.sku+r.title).toLowerCase().includes(search.trim().toLowerCase()))
  return <main className="desk">
    <div className="title6"><h1>税务待确认</h1><small>离线样本目录 · 仅供演示 · 共 {rows.length} 项</small>
      <input className="push6" placeholder="搜索 SKU 或名称" value={search} onChange={e=>find(e.target.value)}/></div>
    <div className="taxNotice">AI 建议，需人工确认；确认人对 NCM 正确性负责</div>
    {rows.map(item=><Review key={item.sku_id} item={item}/>)}
    {!rows.length&&<div className="empty6">暂无匹配的待确认商品</div>}
  </main>
}

function Review({item:t}:{item:Task}){
  const api=useOperations()!
  const [index,choose]=useState(0)
  const [id]=useState(()=>crypto.randomUUID())
  const [busy,wait]=useState(false)
  const [result,note]=useState<string>()
  const selected=t.candidates[index]
  async function submit(code:string|null){
    wait(true)
    note(await api.propose("skus/"+t.sku_id+"/ncm",{ncm:code,request_id:id}))
    wait(false)
  }
  return <article className="box6 cap6 ncmCard">
    <header><h2>{t.title}</h2><span>{t.sku}</span><span className="ml-auto">{t.status} · 需核对 {t.missing.join("、")||"商品用途"}</span></header>
    <div className="choices">{t.candidates.map((c,i)=>
      <button key={c.ncm} disabled={busy||result===""} aria-pressed={index===i} onClick={()=>choose(i)}>
        <span><b>{c.ncm}</b><span className={"pill6 "+(c.confidence>=.8?"green6":c.confidence>=.5?"orange6":"red6")}>{Math.round(c.confidence*100)}%</span></span>
        <strong>{c.desc}</strong><small>{c.reason}</small></button>)}</div>
    {!selected&&<p>本地目录未命中，无法确认编码。</p>}
    <footer className="row6">
      {result&&<span role="alert">{result}</span>}
      {result===""?<Link className="link6" href="/approvals">已提交 · 去审批中心</Link>:<>
        <button className="link6 push6" disabled={busy||t.status==="需补参数"} onClick={()=>submit(null)}>拒绝并标需补参数</button>
        <button className="btn6" disabled={busy||t.candidates.length<2} onClick={()=>choose((index+1)%t.candidates.length)}>换一个</button>
        <button className="btn6 blue6" disabled={busy||!selected} onClick={()=>submit(selected.ncm)}>提交人工确认 {selected?.ncm}</button>
      </>}
    </footer>
  </article>
}
