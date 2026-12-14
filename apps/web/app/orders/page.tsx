"use client"
import { ExternalLink, Info } from "lucide-react"
import { Page } from "@/components/panel"
import { OrderTable } from "@/components/order-table"

export default function Orders() {
  return (
    <Page title="订单与售后">
      <div className="readOnly">
        <Info size={16} />
        本页只读；发货、开票、打单请在 UpSeller 完成
        <a href="https://www.upseller.com/" target="_blank" rel="noopener noreferrer">
          打开 UpSeller <ExternalLink size={14} />
        </a>
      </div>
      <OrderTable />
    </Page>
  )
}
