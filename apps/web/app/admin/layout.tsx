import Link from "next/link"
import { ShieldCheck, ArrowLeft } from "lucide-react"
import "./admin.css"
export const metadata = { title: "ML ERP · 管理员系统" }
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="adminArea">
      <header>
        <ShieldCheck size={22} />
        <strong>ML ERP　管理员系统</strong>
        <span>仅管理员可见</span>
        <Link href="/">
          <ArrowLeft size={15} />
          返回业务端
        </Link>
      </header>
      {children}
    </main>
  )
}
