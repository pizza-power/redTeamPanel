export interface Engagement {
  id: number
  name: string
  description: string
  created_at: string
  updated_at: string
  finding_count?: number
}

export interface Finding {
  id: number
  engagement_id: number
  title: string
  date: string
  type: FindingType | string
  severity: Severity | string
  status: Status | string
  notes: string
  location: string
  validated: boolean
  ticketed: boolean
  ticket_ref: string
  created_at: string
  updated_at: string
  evidence?: Evidence[]
}

export interface Evidence {
  id: number
  finding_id: number
  filename: string
  original_name: string
  mime_type: string
  size_bytes: number
  uploaded_at: string
}

export interface NoteAttachment {
  id: number
  note_id: number
  filename: string
  original_name: string
  mime_type: string
  size_bytes: number
  uploaded_at: string
}

export interface EngagementNote {
  id: number
  engagement_id: number
  title: string
  content: string
  show_in_timeline: boolean
  created_at: string
  updated_at: string
  attachments?: NoteAttachment[]
}

export interface TestPlan {
  id?: number
  engagement_id: number
  content: string
  updated_at?: string
}

export interface FindingTemplate {
  id: string
  title: string
  type: string
  severity: string
  notes: string
}

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  page: number
  limit: number
  total_pages: number
}

export type FindingType = "web" | "misconfiguration" | "ad" | "credentials" | "network" | "misc"
export type Severity = "high" | "medium" | "low"
export type Status = "open" | "in_progress" | "closed"

export const FINDING_TYPES: { value: FindingType; label: string }[] = [
  { value: "web", label: "Web" },
  { value: "misconfiguration", label: "Misconfiguration" },
  { value: "ad", label: "Active Directory" },
  { value: "credentials", label: "Credentials" },
  { value: "network", label: "Network" },
  { value: "misc", label: "Misc" },
]

export const SEVERITIES: { value: Severity; label: string }[] = [
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
]

export const STATUSES: { value: Status; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In Progress" },
  { value: "closed", label: "Closed" },
]
