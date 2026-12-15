import { redirect } from "next/navigation"
import Products from "@/components/bi/products"
import Finance from "@/components/bi/finance"
import { Report } from "@/components/bi/report"
export default function Analysis({ params }: { params: { report: string } }) {
  if (params.report === "stock") redirect("/inventory/overview")
  if (params.report === "messages") redirect("/customer")
  if (params.report === "products") return <Products />
  if (["full", "profit"].includes(params.report))
    return <Finance key={params.report} profit={params.report === "profit"} />
  return <Report key={params.report} slug={params.report} />
}
