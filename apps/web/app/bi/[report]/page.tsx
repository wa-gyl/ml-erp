import { Report } from "@/components/bi/report"
export default function Analysis({ params }: { params: { report: string } }) {
  return <Report key={params.report} slug={params.report} />
}
