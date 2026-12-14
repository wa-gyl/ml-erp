import Diagnostics from "./diagnostics"
import "./globals.css"

export const metadata = { title: "Mercado Livre ERP" }

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="zh-CN"><body><Diagnostics />{children}</body></html>
}
