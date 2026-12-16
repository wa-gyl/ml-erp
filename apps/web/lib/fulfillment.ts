import { Order, queueNames } from "./operations"
import type { Job } from "./risk"
export const stages = [0, 7, 1, 3, 2, 4, 5]
export const next = ["选择仓库", "开票", "发货", "打单", "确认揽收", "查看详情", "恢复待分配", "推仓"]
export const nextAction = (o: Order) => (o.queue === 3 && !o.label ? "取面单" : next[o.queue])
export function block(j: Job, action: string, retry: boolean) {
  if (![...stages.slice(0, -1)].includes(j.queue)) return "订单已发货或搁置"
  if (j.reason && (!retry || !j.failure || j.buffering || j.addressMissing || j.short || !j.mapped))
    return j.reason
  if (action === "打单" && !j.invoiced) return "尚未开票，请先完成开票"
  if (action === "发货" && !j.printed) return "尚未打印面单，请先打单"
  if (next[j.queue] !== action && nextAction(j) !== action)
    return queueNames[j.queue] + "，请先" + nextAction(j)
  return ""
}
export function advance(o: Order, action: string): Partial<Order> {
  switch (action) {
    case "推仓":
      return { pushed: true, agency: false, queue: o.invoiced ? 3 : 1 }
    case "开票":
      return { invoiced: true, queue: 3 }
    case "取面单":
      return { label: true }
    case "打单":
      return { label: true, printed: true, queue: 2 }
    case "发货":
      return { queue: 4 }
    case "确认揽收":
      return { queue: 5 }
    default:
      return {}
  }
}
