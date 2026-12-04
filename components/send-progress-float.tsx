"use client"

import { useSyncExternalStore } from "react"
import { CheckCircle2, Loader2, X } from "lucide-react"
import { dismissSendJob, getSendJob, subscribeSendJob } from "@/lib/send-progress"

export function SendProgressFloat() {
  const job = useSyncExternalStore(subscribeSendJob, getSendJob, () => null)
  if (!job) return null

  const percent = job.total > 0 ? Math.min(100, Math.round((job.current / job.total) * 100)) : 0

  return (
    <div className="fixed bottom-4 right-4 z-[80] w-[min(100vw-2rem,20rem)] rounded-2xl border border-[#E8EAEB] bg-white p-4 shadow-xl">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#00D47E]/20 text-[#0B1F14]">
          {job.done ? <CheckCircle2 className="h-4 w-4" /> : <Loader2 className="h-4 w-4 animate-spin" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[#0B1F14]">{job.title}</p>
          <p className="mt-0.5 text-xs text-[#8D959D]">
            {job.done
              ? `${job.sent} sent${job.failed ? `, ${job.failed} failed` : ""}`
              : `Sending ${job.current} of ${job.total}`}
          </p>
          {job.lastError && (
            <p className="mt-1 line-clamp-3 text-xs leading-5 text-red-700">{job.lastError}</p>
          )}
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E8EAEB]">
            <div className="h-full rounded-full bg-[#00D47E] transition-all" style={{ width: `${percent}%` }} />
          </div>
        </div>
        {job.done && (
          <button
            type="button"
            onClick={dismissSendJob}
            className="rounded-lg p-1 text-[#8D959D] hover:bg-[#F7FBF8] hover:text-[#0B1F14]"
            aria-label="Dismiss send progress"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  )
}
