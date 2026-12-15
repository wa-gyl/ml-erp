import {
  LayoutDashboard,
  Package,
  ChartNoAxesCombined,
  Target,
  ShoppingBag,
  Undo2,
  Warehouse,
  Boxes,
  FilePenLine,
  ScanEye,
  Compass,
  MessagesSquare,
  ClipboardCheck,
  Truck,
  ReceiptText,
  Headset,
} from "lucide-react"
import { queueNames, queuePaths, stockViews } from "./operations"

export const mainMenu = [
  ["经营总览", "/", LayoutDashboard],
  ["商品分析", "/bi/products", Package],
  ["交易分析", "/bi/realtime", ChartNoAxesCombined],
  ["竞争力分析", "/bi/strength", Target],
  ["订单管理", "/orders", ShoppingBag],
  ["退货管理", "/bi/returns", Undo2],
  ["库存管理", "/inventory/overview", Warehouse],
  ["FULL仓费用", "/bi/full", Boxes],
  ["Listing优化", "/bi/listing", FilePenLine],
  ["竞品监控", "/bi/monitor", ScanEye],
  ["经营决策", "/bi/decision", Compass],
  ["售前消息", "/customer", MessagesSquare],
  ["售后消息", "/aftersales", Headset],
] as const
export const systemMenu = [
  ["采购", "/purchase", Truck],
  ["审批中心", "/approvals", ClipboardCheck],
  ["税务待确认", "/tax/pending", ReceiptText],
] as const
export const trading = [
  ["即时分析", "/bi/realtime"],
  ["历史分析", "/bi/history"],
  ["广告流量", "/bi/ads"],
  ["利润分析", "/bi/profit"],
]
export const queues = queueNames.map((n, i) => [n, i === 2 ? "/orders" : "/orders/" + queuePaths[i]])
export const groups: Record<string, string[][]> = {
  商品分析: [
    ["商品分析", "/bi/products"],
    ["商品与定价", "/pricing"],
    ["配对管理", "/pricing/mapping"],
  ],
  交易分析: trading,
  订单管理: [["订单与售后", "/orders"], ...[0, 7, 1, 3, 4, 5, 6].map((i) => queues[i])],
  库存管理: stockViews,
}
export const titles: Record<string, string> = Object.fromEntries(
  [...mainMenu, ...Object.values(groups).flat()].map(([label, path]) => [path, label]),
)
