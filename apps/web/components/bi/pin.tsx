"use client"
import { Pin } from "lucide-react"
import { useLocal } from "@/lib/local"
import { usePathname } from "next/navigation"

export function CardPin({ section }: { section: string }) {
  const [fixed, set] = useLocal("bi.section." + usePathname(), "")
  const active = fixed === section
  return (
    <button
      className="biPin"
      title={active ? "取消固定" : "固定到指标下方"}
      aria-label={"固定" + section}
      aria-pressed={active}
      onClick={() => set(active ? "" : section)}
    >
      <Pin size={14} />
    </button>
  )
}
