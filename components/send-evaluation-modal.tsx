"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { CheckCircle2, XCircle, Loader2, Clock, TrendingUp, Users } from "lucide-react"
import { EmailStatusTags } from "@/components/email-status-tags"
import { mergeEmailStatus, readLocalEmailStatus, rememberEmailStatus, type EmailStatus } from "@/lib/email-status"
import { beginSendJob, finishSendJob, isSendJobRunning, tickSendJob } from "@/lib/send-progress"

interface SendEvaluationsModalProps {
  eventId: number
  open: boolean
  onClose: () => void
  supabase: any
}

interface SendResult {
  successful: Array<{ id: number; name: string; email: string }>
  failed: Array<{ id: number; name: string; email: string; error: string }>
}

interface Attendee {
  id: number
  personal_name: string
  last_name: string
  email: string
  hassentevaluation: boolean
  payment_status?: string
  roles?: string[]
  attendance?: { date?: number; status?: string }[] | Record<string, boolean> | null
  email_status?: EmailStatus | null
}

export default function SendEvaluationsModal({
  eventId,
  open,
  onClose,
  supabase,
}: SendEvaluationsModalProps) {
  const [attendees, setAttendees] = useState<Attendee[]>([])
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [attendedOnly, setAttendedOnly] = useState(false)
  const [result, setResult] = useState<SendResult | null>(null)
  const [showOnlyAttendees, setShowOnlyAttendees] = useState(false)

  // Fetch attendees
  useEffect(() => {
    if (!open) return
    const fetchAttendees = async () => {
      setLoading(true)
      const columns =
        "id, personal_name, last_name, email, hassentevaluation, payment_status, roles, attendance"
      let { data, error } = await supabase.from("attendees").select(columns).eq("event_id", eventId)
      if (!error && data) {
        const local = readLocalEmailStatus()
        setAttendees(
          data.map((attendee: Attendee) => ({
            ...attendee,
            email_status: mergeEmailStatus(local[String(attendee.id)], attendee.email_status),
          })),
        )
      }
      setLoading(false)
    }
    fetchAttendees()
    setResult(null)
    setAttendedOnly(false)
  }, [eventId, open, supabase])

  // Helper for days present
  const countDaysPresent = (attendance: Attendee["attendance"]) => {
    if (!attendance) return 0
    if (Array.isArray(attendance)) {
      return attendance.filter((record) => record?.status === "Present").length
    }
    return Object.values(attendance).filter(Boolean).length
  }

  const wasPresent = (attendance: Attendee["attendance"]) => {
    if (!attendance) return false
    if (Array.isArray(attendance)) {
      return attendance.some((record) => record && typeof record === "object" && (record as { status?: string }).status === "Present")
    }
    return Object.values(attendance).some(Boolean)
  }

  // Filter logic
  const filteredAttendees = attendees
    .filter(a => {
      if (attendedOnly && !wasPresent(a.attendance)) return false
      const fullName = `${a.last_name || ""}, ${a.personal_name || ""}`.toLowerCase()
      const email = (a.email || "").toLowerCase()
      const query = searchQuery.toLowerCase()
      return fullName.includes(query) || email.includes(query)
    })
    .filter(a => {
      if (!showOnlyAttendees) return true
      const days = countDaysPresent(a.attendance)
      const roles = a.roles || []
      const isAttendee = roles.some(r => r.toLowerCase() === "attendee")
      return isAttendee && days > 0
    })

  // Select toggles
  const toggleSelectAll = () => {
    const filteredIds = filteredAttendees.map(a => a.id)
    if (filteredIds.every(id => selectedIds.includes(id))) {
      setSelectedIds(prev => prev.filter(id => !filteredIds.includes(id)))
    } else {
      setSelectedIds(prev => [...new Set([...prev, ...filteredIds])])
    }
  }

  const toggleSelect = (id: number) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    )
  }

  // Email sending
  const sendEmails = () => {
    if (!selectedIds.length) {
      alert("Please select at least one attendee.")
      return
    }
    const recipients = attendees.filter(
      (attendee) => selectedIds.includes(attendee.id) && String(attendee.email || "").trim().includes("@"),
    )
    if (!recipients.length) {
      alert("None of the selected participants have an email address.")
      return
    }
    if (isSendJobRunning()) {
      alert("An email send is already in progress.")
      return
    }

    const ids = recipients.map((attendee) => attendee.id)
    handleClose()
    beginSendJob("Send evaluations", ids.length)

    void (async () => {
      for (const id of ids) {
        let ok = false
        try {
          const res = await fetch("/api/send-evaluations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ eventId, attendeeIds: [id] }),
          })
          const data = await res.json().catch(() => ({}))
          ok = res.ok && (data.result?.successful?.length || 0) > 0
          if (ok) rememberEmailStatus([id], { evaluation: true })
          else tickSendJob(false, data.result?.failed?.[0]?.error || data.error || `Request failed (${res.status})`)
        } catch (error) {
          ok = false
          tickSendJob(false, error instanceof Error ? error.message : "Network error")
        }
        if (ok) tickSendJob(true)
        if (ids[ids.length - 1] !== id) await new Promise((resolve) => setTimeout(resolve, 1200))
      }
      finishSendJob()
    })()
  }

  const handleClose = () => {
    setSelectedIds([])
    setResult(null)
    onClose()
  }

  // Badge helper
  const getPaymentStatusBadge = (status?: string) => {
    const statusValue = status || "Pending"
    switch (statusValue) {
      case "Fully Paid":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700 border border-green-300">
            <CheckCircle2 className="h-3 w-3" />
            Paid
          </span>
        )
      case "Partially Paid":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700 border border-yellow-300">
            <TrendingUp className="h-3 w-3" />
            Partial
          </span>
        )
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 border border-gray-300">
            <Clock className="h-3 w-3" />
            Pending
          </span>
        )
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-6xl max-h-[80vh] flex flex-col rounded-xl bg-white shadow-lg">
        <DialogHeader className="border-b pb-2 bg-white">
          <div className="flex justify-between items-center">
            <DialogTitle className="text-lg font-bold text-[#1e1b4b]">
              Send Evaluations
            </DialogTitle>

            {/* Action button to toggle visibility */}
            <Button
              variant={showOnlyAttendees ? "secondary" : "outline"}
              onClick={() => setShowOnlyAttendees(!showOnlyAttendees)}
              className={`flex items-center gap-2 ${
                showOnlyAttendees
                  ? "bg-[#1e1b4b] text-white hover:bg-[#2c2970]"
                  : "text-[#1e1b4b] border-[#1e1b4b]"
              }`}
            >
              <Users className="h-4 w-4" />
              {showOnlyAttendees ? "Show All" : "Hide Non-Attendees"}
            </Button>
          </div>
        </DialogHeader>

        {loading ? (
          <p className="text-center py-6 text-gray-600">Loading attendees...</p>
        ) : result ? (
          // ✅ Results View
          <div className="flex flex-col gap-4 overflow-auto bg-white">
            <div className="space-y-3">
              {result.successful.length > 0 && (
                <Alert className="border-green-200 bg-green-50">
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                  <AlertDescription>
                    <div className="font-semibold text-green-800 mb-2">
                      Successfully sent to {result.successful.length} attendee(s)
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-1">
                      {result.successful.map(item => (
                        <div key={item.id} className="text-sm text-green-700">
                          • {item.name} ({item.email})
                        </div>
                      ))}
                    </div>
                  </AlertDescription>
                </Alert>
              )}
              {result.failed.length > 0 && (
                <Alert className="border-red-200 bg-red-50">
                  <XCircle className="h-4 w-4 text-red-600" />
                  <AlertDescription>
                    <div className="font-semibold text-red-800 mb-2">
                      ❌ Failed to send to {result.failed.length} attendee(s)
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-2">
                      {result.failed.map(item => (
                        <div key={item.id} className="text-sm">
                          <div className="font-medium text-red-700">
                            • {item.name} ({item.email})
                          </div>
                          <div className="text-red-600 ml-3 text-xs">
                            Reason: {item.error}
                          </div>
                        </div>
                      ))}
                    </div>
                  </AlertDescription>
                </Alert>
              )}
            </div>
            <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
              <Button onClick={handleClose}>Close</Button>
            </div>
          </div>
        ) : (
          // ✅ Main Table View
          <div className="flex flex-col h-full min-h-0 bg-white">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Input
                type="text"
                placeholder="Search by name or email..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="min-w-[180px] flex-1"
                disabled={sending}
              />
              <div className="inline-flex items-center gap-1 rounded-full bg-[#F7FBF8] p-1 ring-1 ring-[#E8EAEB]">
                {([
                  [false, "Everyone"],
                  [true, "Attended"],
                ] as const).map(([value, label]) => (
                  <button
                    key={label}
                    type="button"
                    disabled={sending}
                    onClick={() => setAttendedOnly(value)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                      attendedOnly === value ? "bg-[#0B1F14] text-white" : "text-[#5c656c]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 border-b pb-3 mb-2 border-gray-200">
              <input
                type="checkbox"
                checked={
                  filteredAttendees.length > 0 &&
                  filteredAttendees.every(a => selectedIds.includes(a.id))
                }
                onChange={toggleSelectAll}
                disabled={sending}
                className="accent-[#1e1b4b]"
              />
              <span className="font-medium text-[#1e1b4b]">Select All</span>
              <span className="text-sm text-gray-500 ml-auto">
                {selectedIds.length} selected
              </span>
            </div>

            {/* Table */}
            <div className="flex-1 overflow-y-auto border border-gray-200 rounded-lg min-h-0">
              <div className="sticky top-0 bg-[#f9fafb] border-b border-gray-200 font-semibold text-sm text-[#1e1b4b]">
                <div className="grid grid-cols-12 gap-4 px-4 py-3">
                  <div className="col-span-1">#</div>
                  <div className="col-span-3">Name</div>
                  <div className="col-span-3">Email</div>
                  <div className="col-span-2 text-center">Role(s)</div>
                  <div className="col-span-1 text-center">Days Present</div>
                  <div className="col-span-2 text-center">Payment</div>
                </div>
              </div>

              {filteredAttendees.length === 0 ? (
                <div className="px-4 py-8 text-center text-gray-500">
                  No attendees found
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {filteredAttendees.map((a, i) => (
                    <div
                      key={a.id}
                      className="grid grid-cols-12 gap-4 px-4 py-3 hover:bg-gray-50 items-center transition"
                    >
                      <div className="col-span-1 flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(a.id)}
                          onChange={() => toggleSelect(a.id)}
                          disabled={sending}
                          className="accent-[#1e1b4b]"
                        />
                        <span className="text-sm text-gray-500">{i + 1}</span>
                      </div>

                      <div className="col-span-3 font-medium text-[#1e1b4b]">
                        {a.last_name}, {a.personal_name}
                        <EmailStatusTags status={a.email_status} evaluated={a.hassentevaluation} />
                      </div>

                      <div className="col-span-3 text-sm text-gray-700 truncate">
                        {a.email || <span className="text-red-500 italic">No email</span>}
                      </div>

                      <div className="col-span-2 text-center">
                        {a.roles && a.roles.length > 0 ? (
                          <span className="text-xs text-gray-700">{a.roles.join(", ")}</span>
                        ) : (
                          <span className="text-gray-400 text-xs italic">—</span>
                        )}
                      </div>

                      <div className="col-span-1 text-center text-sm text-gray-700">
                        {countDaysPresent(a.attendance)}
                      </div>

                      <div className="col-span-2 flex justify-center">
                        {getPaymentStatusBadge(a.payment_status)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-gray-200 mt-4">
              <Button variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button
                onClick={sendEmails}
                disabled={sending}
                className="bg-[#1e1b4b] text-white hover:bg-[#2c2970]"
              >
                {sending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Sending...
                  </>
                ) : (
                  "Send Evaluations"
                )}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
