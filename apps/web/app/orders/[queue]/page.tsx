import Shipping from "../shipping"

export default function Queue({ params }: { params: { queue: string } }) {
  return <Shipping key={params.queue} view={params.queue} />
}
