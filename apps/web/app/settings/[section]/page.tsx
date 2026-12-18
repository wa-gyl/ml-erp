import { notFound } from "next/navigation"
import Settings from "../page"

export default function Section({ params }: { params: { section: string } }) {
  if (!["invoice", "warehouse", "authorization"].includes(params.section)) notFound()
  return <Settings />
}
