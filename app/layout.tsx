import type { Metadata } from "next"
import { Geist } from "next/font/google"
import { Analytics } from "@vercel/analytics/next"
import "./globals.css"
import { Shell } from "@/components/shell-layout"

const geist = Geist({ subsets: ["latin"] })

export const metadata: Metadata = {
  title: "WASPI",
  description:
    "Developed by Petrosphere DSIS for managing events and attendees efficiently.",
  generator: "v0.app",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className={geist.className}>
        {/* ✅ Wrap everything in Shell to include Sonner */}
        <Shell>{children}</Shell>
        <Analytics />
      </body>
    </html>
  )
}
