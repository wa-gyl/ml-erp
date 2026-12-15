import type { Order } from "./operations"
export const stages = [0, 7, 1, 3, 2, 4, 5]
export function nextAction(o: Order) {
  switch (o.queue) {
    case 0:
      return "分仓"
    case 7:
      return "推仓"
    case 1:
      return "开票"
    case 3:
      return o.label ? "打印" : "取面单"
    case 2:
      return !o.invoiced ? "开票" : !o.printed ? (o.label ? "打印" : "取面单") : "确认出库"
    case 4:
      return "确认揽收"
    default:
      return ""
  }
}
export function advance(o: Order, action: string, warehouse: string): Partial<Order> | null {
  if (action === "搁置" && ![5, 6].includes(o.queue)) return { queue: 6 }
  if (action === "恢复待分配" && o.queue === 6)
    return { queue: 0, task: "", pushed: false, label: false, printed: false }
  if (action !== nextAction(o)) return null
  switch (action) {
    case "分仓":
      return { warehouse, task: "WH-" + o.id.slice(-8), queue: 7 }
    case "推仓":
      return { pushed: true, agency: false, queue: o.invoiced ? 3 : 1 }
    case "开票":
      return o.tag === "Buffering" ? null : { invoiced: true, queue: 3 }
    case "取面单":
      return { label: true, queue: 3 }
    case "打印":
      return { printed: true, queue: 2 }
    case "确认出库":
      return { queue: 4 }
    case "确认揽收":
      return { queue: 5 }
    default:
      return null
  }
}
