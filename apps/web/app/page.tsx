import Link from "next/link"
import { Card } from "@/components/ui/card"
import metadata from "../package.json"

export default function Home() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f6f1] p-6 text-[#20392e]">
      <Card className="w-full max-w-md rounded-2xl border-stone-200 p-8">
        <div className="mb-10 flex items-center justify-between text-xs font-medium">
          <span className="rounded-md bg-amber-300 px-3 py-1.5">M0 · 项目骨架</span>
          <span className="font-mono text-stone-500">v{metadata.version}</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">Mercado Livre ERP</h1>
        <p className="mt-2 text-stone-600">巴西 · 单店运营管理系统</p>
        <Link className="mt-6 inline-block rounded-lg bg-[#193c31] px-4 py-2 text-sm font-medium text-white" href="/inventory">库存管理 →</Link>
      </Card>
    </main>
  )
}
