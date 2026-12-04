"use client"

import { Toaster } from "sonner"
import { SendProgressFloat } from "@/components/send-progress-float"

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      {/* ✅ Global Sonner Toaster */}
      <SendProgressFloat />
      <Toaster
        richColors
        position="top-right"
        closeButton
      />
    </>
  )
}
