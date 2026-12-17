import { redirect } from "next/navigation"
import { Page } from "@/components/panel"
import Products from "@/components/bi/products"
import Finance from "@/components/bi/finance"
import { Report } from "@/components/bi/report"
export default function Analysis({ params }: { params: { report: string } }) {
  if (params.report === "overview") redirect("/")
  if (params.report === "stock") redirect("/inventory/overview")
  if (params.report === "products") return <Products />
  if (["full", "profit"].includes(params.report))
    return <Finance key={params.report} profit={params.report === "profit"} />
  if (!["realtime", "history"].includes(params.report))
    return (
      <Page title="建设中">
        <div className="panel blank">接口未接入</div>
      </Page>
    )
  return <Report key={params.report} slug={params.report} />
}
