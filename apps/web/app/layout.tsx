import "./globals.css"
import "./p2.css"
import "./tax.css"
import { TaxProvider } from "@/components/tax"
import Shell from "./shell"

export const metadata = { title: "ML ERP · HLSBRASIL" }

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <TaxProvider>
          <Shell>{children}</Shell>
        </TaxProvider>
      </body>
    </html>
  )
}
