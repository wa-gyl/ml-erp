import { advisor } from "@/lib/insights/advisor"
import type { Insight } from "@/lib/insights/rules"
export function RuleNote({ text, items }: { text: string; items: Insight[] }) {
  const result = advisor.advise(structuredClone(items))
  const sources = result.status === "已接入" ? result.evidenceIds.map(id => items.find(i => i.id === id)) : []
  return (
    <div className="ruleNote">
      <div className="row6">
        <span className="pill6">规则</span>
        {text}
      </div>
      <details>
        <summary>AI 建议 · {result.status}</summary>
        {result.status === "未接入" ? "未连接模型，仅显示规则判断。" : sources.length && sources.every(Boolean) ?
          <p>AI 建议 · {result.suggestion}　依据：{sources.map(i => i?.object + " · " + i?.message).join("、")}</p>
          : "缺少可核对的证据，未展示建议"}
      </details>
    </div>
  )
}
