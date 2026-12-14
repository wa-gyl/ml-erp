import Image from "next/image"
import { Product } from "@/lib/adapter"

export default function ProductInfo({ product: p }: { product: Product }) {
  return (
    <div className="product">
      <Image src={"/products/" + p.photo + ".jpg"} alt="" width={48} height={48} unoptimized />
      <div>
        <b>{p.name}</b>
        <small>{p.sku}</small>
      </div>
    </div>
  )
}
