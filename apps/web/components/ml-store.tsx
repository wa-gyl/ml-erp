import Link from "next/link"
import { useState } from "react"
import { useResource } from "./operation-form"
import { request, message } from "./local-operations"

type Snapshot = {
  name:string; seller:string; time:string; orderCount:number; itemCount:number
  orders:{id:string; title:string; status:string; date:string; amount:number|null; currency:string|null}[]
  items:{id:string; title:string; status:string; stock:number|null; price:number|null; currency:string|null}[]
}
type Result = {snapshot: Snapshot|null}
const time = (date:string) => new Date(date).toLocaleString("sv-SE",{timeZone:"America/Sao_Paulo"})
const money = (value:number|null, currency:string|null) => value == null || !currency ? "接口未接入" : currency+" "+value.toFixed(2)

export function MLStore({path}:{path:string}) {
  const {data,loading} = useResource<{authorized:boolean;problem?:string;expires_at?:string}>("ml/status")
  const [page, turn] = useState(0)
  if (!data) return loading
  if (!data.authorized) return <section className="m-5 bg-white p-6 rounded border">
    <h1 className="text-lg font-bold">连接美客多巴西站</h1>
    <p className="my-4">{data.problem || (data.expires_at ? "请刷新或重新授权当前应用。" : "授权后可从美客多读取订单、商品和平台可售库存。")}</p>
    <Link className="btn6 blue6" href="/settings/authorization">前往店铺授权</Link>
  </section>
  return <StorePage key={page} page={page} turn={turn} path={path}/>
}

function StorePage({path,page,turn}:{path:string;page:number;turn:(page:number)=>void}) {
  const url = "ml/snapshot?page="+page
  const {data,loading} = useResource<Result>(url)
  const [fresh,set] = useState<Result>()
  const [busy,wait] = useState(false)
  const [error,warn] = useState("")
  const view = fresh || data
  if (!view) return loading
  const s = view.snapshot
  const orders = path === "/" || path === "/orders"
  const items = path !== "/orders"
  return <main className="p-4 space-y-4">
    <section className="bg-white rounded border p-4 flex items-center gap-4">
      <strong>{s ? s.name+" · "+s.seller : "Mercado Livre · 巴西站"}</strong>
      <span>{s ? "最近同步 "+time(s.time)+"（巴西时间）" : "本页尚未同步"}</span>
      <Link href="/settings/authorization" className="ml-auto text-blue-600">店铺授权</Link>
      <button className="btn6 blue6" disabled={busy} onClick={async()=>{
        wait(true);warn("")
        try { set(await request<Result>(url,{})) } catch(e) { warn(message(e)) } finally {wait(false)}
      }}>{busy?"正在读取美客多…":"同步本页"}</button>
    </section>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <div className="flex gap-3 items-center">
      平台只读 · 每页各 20 条，最多查看前 50 页。仅更新当前页，不执行发货或改库存。
      <button className="btn6 ml-auto" disabled={busy || !page} onClick={()=>turn(page-1)}>上一页</button>
      第 {page+1} 页
      <button className="btn6" disabled={busy || !s || page>=49 || (page+1)*20>=Math.max(orders?s.orderCount:0,items?s.itemCount:0)} onClick={()=>turn(page+1)}>下一页</button>
    </div>
    {s && orders && <Grid title={"平台订单 · 共 "+s.orderCount+" 单"} columns={["订单号","商品","下单时间（巴西）","状态","金额"]}
      rows={s.orders.map(o=>[o.id,o.title,time(o.date),o.status,money(o.amount,o.currency)])}/>}
    {s && items && <Grid title={"商品与平台库存 · 共 "+s.itemCount+" 个刊登"} columns={["商品 ID","商品","状态","售价","平台可售"]}
      rows={s.items.map(i=>[i.id,i.title,i.status,money(i.price,i.currency),String(i.stock??"接口未接入")])}/>}
  </main>
}

function Grid({title,columns,rows}:{title:string;columns:string[];rows:string[][]}) {
  return <section className="bg-white rounded border overflow-auto">
    <h2 className="font-bold p-3">{title}</h2>
    <table className="w-full text-left text-sm"><thead className="bg-slate-50"><tr>{columns.map(c=><th className="p-2" key={c}>{c}</th>)}</tr></thead>
      <tbody>{rows.map(row=><tr key={row[0]} className="border-t">{row.map((cell,i)=><td key={i} className="p-2">{cell}</td>)}</tr>)}</tbody>
    </table>
    {!rows.length && <p className="p-4">本页无记录</p>}
  </section>
}
