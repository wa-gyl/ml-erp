import support from "@/mocks/support.json"
import customer from "@/mocks/customer.json"
import { dateAt } from "@/lib/bi"
import { useLocal } from "@/lib/local"

export function questions() {
  return customer.items
    .map((q) => ({ ...q, date: dateAt(q.time.startsWith("昨天") ? -1 : 0) }))
    .sort((a, b) => b.date.localeCompare(a.date))
}
export function useTickets() {
  const [edits] = useLocal<Record<string, { state: string }>>("v5.tickets", {})
  return support.cases.map((t) => ({ ...t, date: dateAt(), state: edits[t.id]?.state ?? t.state }))
}
