//components/download-certificates-modal.tsx
"use client"

import { useState, useEffect, useMemo } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Search, Download, Loader2, Award, Trophy, CalendarCheck } from "lucide-react"
import { supabase } from "@/lib/supabase-client"
import { PDFDocument } from "pdf-lib"
import JSZip from "jszip"
import { formatCertificateName } from "@/lib/certificate-name"

type TemplateType = "participation" | "awardee" | "attendance"

const TEMPLATE_TYPES: { value: TemplateType; label: string; icon: any; description: string }[] = [
  {
    value: "participation",
    label: "Participation",
    icon: Award,
    description: "For all participants"
  },
  {
    value: "awardee",
    label: "Awardee",
    icon: Trophy,
    description: "For special awardees"
  },
  {
    value: "attendance",
    label: "Attendance",
    icon: CalendarCheck,
    description: "For attendance record"
  }
]

interface Attendee {
  id: number
  personal_name: string
  middle_name: string | null
  last_name: string
  email: string
  reference_id: string
  hasevaluation: boolean
  attendance: { status?: string }[] | null
}

type PeopleFilter = "everyone" | "attended"
type DuplicateFilter = "include" | "exclude"
type DownloadMode = "each" | "zip-one" | "zip-separate"

function hasAttended(attendance: { status?: string }[] | null) {
  return Array.isArray(attendance) && attendance.some((record) => record?.status === "Present")
}

function normalizeMatch(value?: string | null) {
  return String(value || "").toLowerCase().replace(/\s+/g, " ").trim()
}

function excludeDuplicateAttendees(list: Attendee[]) {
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

  const kept = new Map<number, Attendee>()
  list.forEach((attendee) => {
    const root = find(attendee.id)
    const current = kept.get(root)
    if (!current || attendee.id < current.id) kept.set(root, attendee)
  })

  return [...kept.values()]
}

interface DownloadCertificatesModalProps {
  eventId: number
  eventName: string
  open: boolean
  onClose: () => void
}

export default function DownloadCertificatesModal({
  eventId,
  eventName,
  open,
  onClose,
}: DownloadCertificatesModalProps) {
  const [attendees, setAttendees] = useState<Attendee[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateType>("participation")
  const [availableTemplates, setAvailableTemplates] = useState<Set<TemplateType>>(new Set())
  const [searchQuery, setSearchQuery] = useState("")
  const [peopleFilter, setPeopleFilter] = useState<PeopleFilter>("everyone")
  const [duplicateFilter, setDuplicateFilter] = useState<DuplicateFilter>("include")
  const [downloadMode, setDownloadMode] = useState<DownloadMode>("each")
  const [loading, setLoading] = useState(false)
  const [downloading, setDownloading] = useState(false)

  // Fetch attendees when modal opens
  useEffect(() => {
    if (open) {
      fetchAvailableTemplates()
      fetchAttendees()
      setSelectedIds(new Set())
      setSearchQuery("")
      setPeopleFilter("everyone")
      setDuplicateFilter("include")
      setDownloadMode("each")
    }
  }, [open, eventId])

  const fetchAvailableTemplates = async () => {
    const templates = new Set<TemplateType>()

    for (const type of TEMPLATE_TYPES) {
      try {
        const response = await fetch(`/api/certificate-template?eventId=${eventId}&templateType=${type.value}`)
        if (response.ok) {
          const data = await response.json()
          if (data.template) {
            templates.add(type.value)
          }
        }
      } catch (error) {
        console.error(`Error loading ${type.value} template:`, error)
      }
    }

    setAvailableTemplates(templates)
    // If multiple exist, default to participation if it exists, else the first available
    if (templates.size > 0 && !templates.has("participation")) {
      setSelectedTemplate(Array.from(templates)[0])
    }
  }

  const fetchAttendees = async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from("attendees")
        .select("id, personal_name, middle_name, last_name, email, reference_id, hasevaluation, attendance")
        .eq("event_id", eventId)
        .order("last_name", { ascending: true })

      if (error) throw error
      setAttendees(data || [])
    } catch (error) {
      console.error("Error fetching attendees:", error)
      alert("Failed to load attendees")
    } finally {
      setLoading(false)
    }
  }

  // Filter attendees based on search
  const filteredAttendees = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    const scoped = attendees.filter((attendee) => peopleFilter !== "attended" || hasAttended(attendee.attendance))
    const unique = duplicateFilter === "exclude" ? excludeDuplicateAttendees(scoped) : scoped
    if (!query) return unique
    return unique.filter((attendee) => {
      const fullName = `${attendee.personal_name} ${attendee.middle_name || ""} ${attendee.last_name}`.toLowerCase()
      const email = attendee.email?.toLowerCase() || ""
      return fullName.includes(query) || email.includes(query)
    })
  }, [attendees, searchQuery, peopleFilter, duplicateFilter])

  // Check if all filtered attendees are selected
  const allSelected = filteredAttendees.length > 0 &&
    filteredAttendees.every((a) => selectedIds.has(a.id))

  // Toggle select all
  const toggleSelectAll = () => {
    if (allSelected) {
      // Deselect all filtered attendees
      const newSelected = new Set(selectedIds)
      filteredAttendees.forEach((a) => newSelected.delete(a.id))
      setSelectedIds(newSelected)
    } else {
      // Select all filtered attendees
      const newSelected = new Set(selectedIds)
      filteredAttendees.forEach((a) => newSelected.add(a.id))
      setSelectedIds(newSelected)
    }
  }

  // Toggle individual selection
  const toggleSelection = (id: number) => {
    const newSelected = new Set(selectedIds)
    if (newSelected.has(id)) {
      newSelected.delete(id)
    } else {
      newSelected.add(id)
    }
    setSelectedIds(newSelected)
  }

  // Download certificates
  const handleDownload = async () => {
    if (selectedIds.size === 0) {
      alert("Please select at least one attendee")
      return
    }

    setDownloading(true)
    try {
      const selectedAttendees = attendees.filter((a) => selectedIds.has(a.id))
      const files: { name: string; bytes: ArrayBuffer }[] = []

      for (const attendee of selectedAttendees) {
        try {
          const response = await fetch("/api/generate-certificate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              referenceId: attendee.reference_id,
              templateType: selectedTemplate,
            }),
          })

          if (!response.ok) {
            console.error(`Failed to generate certificate for ${attendee.personal_name} ${attendee.last_name}`)
            continue
          }

          const bytes = await response.arrayBuffer()
          const formalName = formatCertificateName({
            firstName: attendee.personal_name,
            middleName: attendee.middle_name,
            lastName: attendee.last_name,
          })
          files.push({
            name: `Certificate_${selectedTemplate}_${formalName.replace(/[^\w.-]+/g, "_")}.pdf`,
            bytes,
          })
        } catch (error) {
          console.error(`Error downloading certificate for ${attendee.personal_name}:`, error)
        }
      }

      if (files.length === 0) {
        alert("Failed to download certificates")
        return
      }

      const saveFile = (blob: Blob, filename: string) => {
        const url = window.URL.createObjectURL(blob)
        const link = document.createElement("a")
        link.href = url
        link.download = filename
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        window.URL.revokeObjectURL(url)
      }

      if (downloadMode === "each") {
        for (const file of files) {
          saveFile(new Blob([file.bytes], { type: "application/pdf" }), file.name)
          await new Promise((resolve) => setTimeout(resolve, 400))
        }
      } else {
        const zip = new JSZip()
        if (downloadMode === "zip-separate") {
          files.forEach((file) => zip.file(file.name, file.bytes))
        } else {
          const merged = await PDFDocument.create()
          for (const file of files) {
            const source = await PDFDocument.load(file.bytes)
            const pages = await merged.copyPages(source, source.getPageIndices())
            pages.forEach((page) => merged.addPage(page))
          }
          zip.file(`Certificates_${selectedTemplate}.pdf`, await merged.save())
        }
        const zipBlob = await zip.generateAsync({ type: "blob" })
        const stamp = new Date().toISOString().slice(0, 10)
        saveFile(zipBlob, `${eventName.replace(/[^\w.-]+/g, "_")}_Certificates_${stamp}.zip`)
      }

      alert(`Successfully downloaded ${files.length} certificate(s)`)
      onClose()
    } catch (error) {
      console.error("Error downloading certificates:", error)
      alert("Failed to download certificates")
    } finally {
      setDownloading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Download Certificates</DialogTitle>
          <DialogDescription>
            Choose a certificate type and select attendees to download.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          {TEMPLATE_TYPES.map((type) => {
            const Icon = type.icon
            const isAvailable = availableTemplates.has(type.value)
            return (
              <button
                key={type.value}
                onClick={() => isAvailable && setSelectedTemplate(type.value)}
                disabled={!isAvailable || downloading}
                className={`p-3 rounded-lg border-2 text-left transition-all ${selectedTemplate === type.value
                    ? "border-primary bg-primary/5"
                    : isAvailable
                      ? "border-border hover:border-primary/50"
                      : "border-border opacity-50 cursor-not-allowed"
                  }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <Icon className={`h-4 w-4 ${selectedTemplate === type.value ? "text-primary" : "text-muted-foreground"}`} />
                  <span className="text-sm font-semibold">{type.label}</span>
                </div>
                <p className="text-[10px] text-muted-foreground leading-tight">{type.description}</p>
                {!isAvailable && <p className="text-[10px] text-red-500 mt-1">Not configured</p>}
              </button>
            )
          })}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="rounded-2xl border border-[#E8EAEB] bg-[#F7FBF8] p-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8D959D]" />
                <Input
                  placeholder="Search name or email"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-9 rounded-full border-[#E8EAEB] bg-white pl-9 text-sm"
                />
              </div>

              <div className="inline-flex items-center gap-1 rounded-full bg-white p-1 ring-1 ring-[#E8EAEB]">
                {([
                  ["everyone", "Everyone"],
                  ["attended", "Attended"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setPeopleFilter(value)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      peopleFilter === value ? "bg-[#0B1F14] text-white" : "text-[#5c656c] hover:bg-[#F7FBF8]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-1 rounded-full bg-white p-1 ring-1 ring-[#E8EAEB]">
                {([
                  ["include", "With duplicates"],
                  ["exclude", "Unique only"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setDuplicateFilter(value)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      duplicateFilter === value ? "bg-[#0B1F14] text-white" : "text-[#5c656c] hover:bg-[#F7FBF8]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 rounded-full bg-white p-1 ring-1 ring-[#E8EAEB]">
                {([
                  ["each", "One by one"],
                  ["zip-separate", "Zip · separate"],
                  ["zip-one", "Zip · one PDF"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    disabled={downloading}
                    onClick={() => setDownloadMode(value)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold disabled:opacity-50 ${
                      downloadMode === value ? "bg-[#017C7C] text-white" : "text-[#5c656c] hover:bg-[#F7FBF8]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {filteredAttendees.length > 0 && (
                <label className="inline-flex cursor-pointer items-center gap-2 pr-1 text-xs font-semibold text-[#1E1E1E]">
                  <Checkbox id="select-all" checked={allSelected} onCheckedChange={toggleSelectAll} />
                  Select all
                  <span className="font-medium text-[#8D959D]">{selectedIds.size}</span>
                </label>
              )}
            </div>
          </div>

          {/* Attendees List */}
          <div className="flex-1 overflow-y-auto space-y-2">
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : filteredAttendees.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                {searchQuery
                  ? "No attendees found matching your search"
                  : peopleFilter === "attended"
                    ? "No one is marked present yet"
                    : "No attendees found"}
              </div>
            ) : (
              filteredAttendees.map((attendee) => (
                <div
                  key={attendee.id}
                  className="flex items-center space-x-3 p-3 rounded-lg border hover:bg-accent cursor-pointer"
                  onClick={() => toggleSelection(attendee.id)}
                >
                  <Checkbox
                    checked={selectedIds.has(attendee.id)}
                    onCheckedChange={() => toggleSelection(attendee.id)}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">
                      {attendee.personal_name} {attendee.middle_name || ""} {attendee.last_name}
                    </p>
                    <p className="text-sm text-muted-foreground truncate">{attendee.email}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={downloading}>
            Cancel
          </Button>
          <Button onClick={handleDownload} disabled={selectedIds.size === 0 || downloading}>
            {downloading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Downloading...
              </>
            ) : (
              <>
                <Download className="mr-2 h-4 w-4" />
                Download {selectedIds.size > 0 ? `(${selectedIds.size})` : ""}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}