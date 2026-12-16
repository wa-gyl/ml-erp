import type { Insight } from "./rules"

// Suggestion text only. No execution callback or write access.
export interface Advisor {
  advise(facts: readonly Insight[]): { status: "未接入" } | { status: "已接入"; suggestion: string; evidenceIds: readonly [string, ...string[]] }
}
export const advisor: Advisor = { advise: () => ({ status: "未接入" }) }
