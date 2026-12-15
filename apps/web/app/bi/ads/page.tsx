import Ads from "./ads"
export default function AdsPage({ searchParams }: { searchParams: { risk?: string } }) {
  return <Ads key={searchParams.risk || "all"} risk={searchParams.risk === "high"} />
}
