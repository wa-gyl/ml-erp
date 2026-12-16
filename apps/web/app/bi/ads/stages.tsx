import { useState } from "react"
import { useOperations, Stage } from "@/components/local-operations"
import { Drawer } from "@/components/panel"

const fields = [
  ["target_roas", "目标 ROAS", 0.01],
  ["loss_limit", "亏损上限 R$", 0.01],
  ["watch_days", "观察期天数", 1],
  ["goal_orders", "目标单量", 1],
  ["goal_reviews", "目标新增评价", 1],
  ["ctr_floor", "CTR 止损线 %", 0.01],
  ["cvr_floor", "CVR 止损线 %", 0.01],
] as const
const suggested: Record<string,number> = {watch_days:14, loss_limit:300, ctr_floor:0.8, cvr_floor:3}
const modes = ["冷启动低价低ROI", "清仓引流", "未设", "稳定盈利"]

function Progress({stage}: {stage: Stage}) {
  const {policy: p, progress: s} = stage
  if (!p.started) return <small>未设置打法，不按盈利目标预警</small>
  if (!s.elapsed) return <small>{p.started} 开始</small>
  const missing = "数据未接入"
  return <span>
    已投 {s.days == null ? missing : s.days + " 天"}　出单 {s.orders ?? missing} / {p.goal_orders ?? "未设"}
   　<span title={s.missing.join("、")}>已亏 {s.loss == null ? (s.missing.includes("阶段日报") ? missing : "部分数据未接入") : "R$ " + s.loss}
      {p.loss_limit != null && " / R$ " + p.loss_limit}</span>
    {p.watch_days && <small>　观察期第 {s.elapsed} / {p.watch_days} 天</small>}
    {p.goal_reviews != null && <small>　评价 {s.reviews ?? missing} / {p.goal_reviews}</small>}
  </span>
}

export function Stages({notify}: {notify:(text:string)=>void}) {
  const api = useOperations()
  const [id, edit] = useState(0)
  const [mode, setMode] = useState("")
  const [level, choose] = useState("活动")
  const [error, warn] = useState("")
  const [busy, setBusy] = useState(false)
  if (!api) return null
  const selected = api.configs.find(c => c.dbId === id)
  const policy = selected?.stage.options[level]
  function group(mode: string) {
    const rows = api!.configs.filter(c => !c.paused && c.stage.policy.strategy === mode)
    if (!rows.length) return null
    return <div key={mode}>
      {rows.map(c => <div key={c.dbId} className="stageRow">
        <b>{mode}</b><span>{c.campaign}</span>
        <Progress stage={c.stage}/>
        <button className="link6" onClick={() => {
          setMode(c.stage.policy.strategy)
          choose(c.stage.source ?? "活动")
          edit(c.dbId)
          warn("")
        }}>设置打法</button>
      </div>)}
    </div>
  }
  return <section className="box6">
    <h2 className="cap6">阶段进度 <small>截至 {api.asOf} · 从阶段开始日累计</small></h2>
    {modes.slice(0,2).map(group)}
    <details><summary>稳定盈利与未设打法</summary>{modes.slice(2).map(group)}</details>
    {selected && <Drawer title={"设置打法 · " + selected.campaign} close={() => edit(0)}>
      <div className="sheetBody">
        <div>{selected.sku}　{selected.stage.listing ?? "链接未关联"}</div>
        <small>优先级为活动 → 链接 → SKU。未设时继承下一层，整套配置生效。</small>
        <div className="row6">{Object.keys(selected.stage.options).map(k =>
          <button key={k} className="btn6" aria-pressed={level === k} onClick={()=>{choose(k);setMode(selected.stage.options[k]?.strategy ?? "未设");warn("")}}>{k}</button>)}</div>
        <form key={level} className="stageForm" onSubmit={async e => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          const body = Object.fromEntries(Array.from(data, ([key,v]) => [key,v || null]))
          setBusy(true)
          const message = await api.strategy(id, level, body.strategy === "未设" ? {strategy:"未设"} : body)
          setBusy(false)
          if (message) return warn(message)
          notify(level + "打法已提交，批准后生效")
          edit(0)
        }}>
          <label>打法<select name="strategy" value={mode} onChange={e=>setMode(e.target.value)}>
            {modes.map(m => <option key={m}>{m}</option>)}
          </select></label>
          <label>阶段开始日<input name="started" type="date" defaultValue={policy?.started ?? api.asOf}/></label>
          {fields.map(([key,label,step]) => <label key={mode+key}>{label}
            <input name={key} type="number" step={step} min={key === "watch_days" || key === "target_roas" ? step : 0}
              max={key.endsWith("_floor") ? 100 : undefined} placeholder="未设" defaultValue={policy?.strategy === mode ? policy[key] ?? "" : mode === modes[0] ? suggested[key] ?? "" : ""}/>
          </label>)}
          <button className="btn6 blue6" disabled={busy}>提交打法审批</button>
        </form>
        {error && <p role="alert" className="red6">{error}</p>}
        <small>冷启动按实际净损益止损。曝光满 10,000 才检查 CTR，点击满 20 才检查 CVR。清空止损线即关闭对应提醒。稳定期优先使用活动的 ROAS objetivo，无明确目标不判断达标。</small>
      </div>
    </Drawer>}
  </section>
}
