import "./globals.css"
import "./p2.css"
import Shell from "./shell"

export const metadata = { title: "ML ERP · HLSBRASIL" }

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  )
}
