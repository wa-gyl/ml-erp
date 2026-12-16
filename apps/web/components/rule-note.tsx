import { advisor } from "@/lib/insights/advisor"
import type { Insight } from "@/lib/insights/rules"
export function RuleNote({ text, items }: { text: string; items: Insight[] }) {
  const result = advisor.advise(items)
  return (
    <div className="ruleNote">
      <div className="row6">
        <span className="pill6">规则</span>
        {text}
      </div>
      <details>
        <summary>AI 建议 · {result.status}</summary>
        {result.status === "未接入" ? "未连接模型，仅显示规则判断。" : result.suggestion}
      </details>
    </div>
  )
}
