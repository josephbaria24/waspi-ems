"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Loader2, Download, FileSpreadsheet } from "lucide-react"
import { supabase } from "@/lib/supabase-client"
import * as XLSX from "xlsx"

interface ExportAttendeesModalProps {
  eventId: number
  eventName: string
  open: boolean
  onClose: () => void
}

type ExportScope = "registered" | "attended"

function normalizeMatch(value?: string | null) {
  return String(value || "").toLowerCase().replace(/\s+/g, " ").trim()
}

function hasAttended(attendance: { status?: string }[] | null) {
  return Array.isArray(attendance) && attendance.some((record) => record?.status === "Present")
}

function excludeDuplicateAttendees<T extends { id: number; email?: string | null; personal_name?: string | null; middle_name?: string | null; last_name?: string | null }>(list: T[]) {
  const parent = new Map<number, number>()
  const find = (id: number): number => {
    const current = parent.get(id) ?? id
    if (current === id) return id
    const root = find(current)
    parent.set(id, root)
    return root
  }
  const unite = (a: number, b: number) => {
    const rootA = find(a)
    const rootB = find(b)
    if (rootA !== rootB) parent.set(rootB, rootA)
  }

  list.forEach((attendee) => parent.set(attendee.id, attendee.id))
  const emailOwner = new Map<string, number>()
  const nameOwner = new Map<string, number>()

  list.forEach((attendee) => {
    const email = normalizeMatch(attendee.email)
    const name = normalizeMatch([attendee.personal_name, attendee.middle_name, attendee.last_name].filter(Boolean).join(" "))
    if (email) {
      const previous = emailOwner.get(email)
      if (previous) unite(previous, attendee.id)
      else emailOwner.set(email, attendee.id)
    }
    if (name) {
      const previous = nameOwner.get(name)
      if (previous) unite(previous, attendee.id)
      else nameOwner.set(name, attendee.id)
    }
  })

  const kept = new Map<number, T>()
  list.forEach((attendee) => {
    const root = find(attendee.id)
    const current = kept.get(root)
    if (!current || attendee.id < current.id) kept.set(root, attendee)
  })

  return [...kept.values()].sort((a, b) => a.id - b.id)
}

export default function ExportAttendeesModal({ eventId, eventName, open, onClose }: ExportAttendeesModalProps) {
  const [loading, setLoading] = useState(false)
  const [scope, setScope] = useState<ExportScope>("registered")
  const [skipDuplicates, setSkipDuplicates] = useState(false)

  const formatDate = (date: string | null) => {
    if (!date) return ""
    return new Date(date).toLocaleDateString()
  }

  const formatAttendance = (attendance: any) => {
    if (!attendance || !Array.isArray(attendance)) return ""
    
    return attendance
      .map((a: any) => {
        const date = new Date(a.date).toLocaleDateString()
        return `${date}: ${a.status}`
      })
      .join("; ")
  }

  const formatPayments = (payments: any) => {
    if (!payments) return ""
    if (typeof payments === "string") return payments
    if (typeof payments === "object") return JSON.stringify(payments)
    return String(payments)
  }

  const exportToExcel = async () => {
    setLoading(true)
    
    try {
      // Fetch all attendees for this event
      const { data: attendees, error } = await supabase
        .from("attendees")
        .select("*")
        .eq("event_id", eventId)
        .order("id", { ascending: true })

      if (error) {
        console.error("Error fetching attendees:", error)
        alert("❌ Failed to fetch attendees")
        setLoading(false)
        return
      }

      if (!attendees || attendees.length === 0) {
        alert("⚠️ No attendees found for this event")
        setLoading(false)
        return
      }

      let exportRows = scope === "attended"
        ? attendees.filter((attendee) => hasAttended(attendee.attendance))
        : attendees

      if (skipDuplicates) {
        exportRows = excludeDuplicateAttendees(exportRows)
      }

      if (exportRows.length === 0) {
        alert(scope === "attended" ? "No attended participants match this export." : "No participants match this export.")
        setLoading(false)
        return
      }

      // Transform data for Excel
      const excelData = exportRows.map((attendee) => ({
        "ID": attendee.id,
        "Reference ID": attendee.reference_id || "",
        "First Name": attendee.personal_name || "",
        "Middle Name": attendee.middle_name || "",
        "Last Name": attendee.last_name || "",
        "Email": attendee.email || "",
        "Mobile Number": attendee.mobile_number || "",
        "Date of Birth": formatDate(attendee.date_of_birth),
        "Address": attendee.address || "",
        "Company": attendee.company || "",
        "Position": attendee.position || "",
        "Company Address": attendee.company_address || "",
        "Status": attendee.status || "Pending",
        "Payment Status": attendee.payment_status || "Pending",
        "Payments": formatPayments(attendee.payments),
        "Attendance": formatAttendance(attendee.attendance),
        "Has Evaluation": attendee.hasevaluation ? "Yes" : "No",
        "Has Sent Evaluation": attendee.hassentevaluation ? "Yes" : "No",
        "Created At": formatDate(attendee.created_at),
        "Updated At": formatDate(attendee.updated_at),
      }))

      // Create workbook and worksheet
      const wb = XLSX.utils.book_new()
      const ws = XLSX.utils.json_to_sheet(excelData)

      // Set column widths
      const colWidths = [
        { wch: 6 },   // ID
        { wch: 20 },  // Reference ID
        { wch: 15 },  // First Name
        { wch: 15 },  // Middle Name
        { wch: 15 },  // Last Name
        { wch: 25 },  // Email
        { wch: 15 },  // Mobile Number
        { wch: 12 },  // Date of Birth
        { wch: 30 },  // Address
        { wch: 20 },  // Company
        { wch: 20 },  // Position
        { wch: 30 },  // Company Address
        { wch: 12 },  // Status
        { wch: 15 },  // Payment Status
        { wch: 30 },  // Payments
        { wch: 40 },  // Attendance
        { wch: 15 },  // Has Evaluation
        { wch: 18 },  // Has Sent Evaluation
        { wch: 18 },  // Created At
        { wch: 18 },  // Updated At
      ]
      ws["!cols"] = colWidths

      // Add worksheet to workbook
      XLSX.utils.book_append_sheet(wb, ws, "Attendees")

      // Generate filename with event name and date
      const scopeLabel = scope === "attended" ? "Attended" : "Registered"
      const duplicateLabel = skipDuplicates ? "_NoDuplicates" : ""
      const fileName = `${eventName.replace(/[^a-z0-9]/gi, "_")}_${scopeLabel}${duplicateLabel}_${new Date().toISOString().split("T")[0]}.xlsx`

      // Download file
      XLSX.writeFile(wb, fileName)

      alert(`✅ Successfully exported ${exportRows.length} attendee(s)!`)
      onClose()
    } catch (error) {
      console.error("Error exporting to Excel:", error)
      alert("❌ Failed to export attendees")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            Export Attendees to Excel
          </DialogTitle>
          <DialogDescription>
            Choose who to include for <strong>{eventName}</strong>, then download the Excel file.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-[#0B1F14]">Who to export</legend>
            {([
              ["registered", "All registered", "Every person who signed up for this event."],
              ["attended", "All attended", "Only people marked present on at least one event day."],
            ] as const).map(([value, label, hint]) => (
              <label
                key={value}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 ${
                  scope === value ? "border-[#00D47E] bg-[#00D47E]/10" : "border-[#E8EAEB] bg-white"
                }`}
              >
                <input
                  type="radio"
                  name="export-scope"
                  checked={scope === value}
                  onChange={() => setScope(value)}
                  className="mt-1 accent-[#00D47E]"
                />
                <span>
                  <span className="block text-sm font-semibold text-[#1E1E1E]">{label}</span>
                  <span className="block text-xs text-[#8D959D]">{hint}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#E8EAEB] px-3 py-2.5">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(event) => setSkipDuplicates(event.target.checked)}
              className="mt-1 accent-[#00D47E]"
            />
            <span>
              <span className="block text-sm font-semibold text-[#1E1E1E]">Exclude duplicates</span>
              <span className="block text-xs text-[#8D959D]">
                Keep one registration when people share an email or full name. The earliest signup is kept.
              </span>
            </span>
          </label>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <p className="text-sm text-blue-900 font-medium mb-2">Excel file will include:</p>
            <ul className="text-sm text-blue-700 space-y-1 list-disc list-inside">
              <li>Personal information (Name, Email, Phone, etc.)</li>
              <li>Company details (if provided)</li>
              <li>Payment status and payment records</li>
              <li>Attendance records with dates</li>
              <li>Evaluation status</li>
              <li>Reference IDs and timestamps</li>
            </ul>
          </div>

          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button onClick={exportToExcel} disabled={loading} className="gap-2">
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Exporting...
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  Export to Excel
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}