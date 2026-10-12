export interface Engagement {
  id: number
  name: string
  description: string
  start_date: string
  end_date: string
  created_at: string
  updated_at: string
  finding_count?: number
}

export interface ScheduleTaskJSON {
  title: string
  description?: string
  phase?: string
  start_date?: string
  end_date?: string
  start_offset?: number
  end_offset?: number
  duration_days?: number
  status?: string
  assignees?: string[]
}

export interface ScheduleDocument {
  format: string
  version: number
  name?: string
  start_date?: string
  end_date?: string
  duration_days?: number
  tasks: ScheduleTaskJSON[]
}

export interface ScheduleImportResult {
  imported: number
  skipped: number
  warnings: string[]
  engagement: Engagement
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

export interface EngagementFile {
  id: number
  engagement_id: number
  filename: string
  original_name: string
  mime_type: string
  size_bytes: number
  category: string
  description: string
  uploaded_by: string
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

export interface User {
  id: number
  username: string
  display_name: string
  role: string
  initials: string
  color: string
  active: boolean
  created_at: string
  updated_at: string
}

export interface TimelineTask {
  id: number
  engagement_id: number
  title: string
  description: string
  phase: string
  start_date: string
  end_date: string
  status: TaskStatus | string
  sort_index: number
  created_at: string
  updated_at: string
  assignees: User[]
}

export interface NmapScan {
  id: number
  engagement_id: number
  original_name: string
  args: string
  scanner: string
  scanner_version: string
  started: string
  finished: string
  elapsed: number
  hosts_up: number
  hosts_total: number
  port_count: number
  size_bytes: number
  uploaded_by: string
  uploaded_at: string
}

export interface NmapPortRow {
  id: number
  scan_id: number
  scan_name: string
  host_id: number
  ip: string
  hostname: string
  mac: string
  mac_vendor: string
  os_name: string
  os_accuracy: number
  protocol: string
  port: number
  state: string
  reason: string
  service: string
  product: string
  version: string
  extrainfo: string
  tunnel: string
  ostype: string
  method: string
  confidence: number
  cpe: string
  scripts: string
  // Only present in JSON exports. The table response omits it and the UI
  // fetches it per row, since it can run to tens of kilobytes per port.
  script_output?: string
}

export interface NmapHostRow {
  id: number
  scan_id: number
  scan_name: string
  ip: string
  hostname: string
  mac: string
  mac_vendor: string
  status: string
  os_name: string
  os_accuracy: number
  os_family: string
  os_device: string
  open_ports: number
  total_ports: number
  distance: number
  last_boot: string
}

export interface NmapFacets {
  states: string[]
  protocols: string[]
  services: string[]
  host_count: number
  port_count: number
}

export interface NmapHostSuggestion {
  ip: string
  hostname: string
  open_ports: number
}

export interface NmapImportJob {
  id: number
  engagement_id: number
  scan_id: number
  original_name: string
  status: "queued" | "running" | "done" | "error"
  error: string
  bytes_total: number
  bytes_read: number
  hosts_done: number
  ports_done: number
  created_at: string
}

export interface PaginatedResponse<T> {
  data: T[]
  total: number
  page: number
  limit: number
  total_pages: number
}

export type FindingType = "web" | "misconfiguration" | "ad" | "credentials" | "network" | "misc"
export type Severity = "critical" | "high" | "medium" | "low" | "informational"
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
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
  { value: "informational", label: "Informational" },
]

export const STATUSES: { value: Status; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In Progress" },
  { value: "closed", label: "Closed" },
]

export type TaskStatus = "planned" | "in_progress" | "blocked" | "done" | "skipped"

export const TASK_STATUSES: { value: TaskStatus; label: string; bar: string; chip: string }[] = [
  { value: "planned", label: "Planned", bar: "bg-slate-500", chip: "bg-slate-500/15 text-slate-300 border-slate-500/30" },
  { value: "in_progress", label: "In Progress", bar: "bg-blue-500", chip: "bg-blue-500/15 text-blue-300 border-blue-500/30" },
  { value: "blocked", label: "Blocked", bar: "bg-amber-500", chip: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  { value: "done", label: "Done", bar: "bg-green-600", chip: "bg-green-600/15 text-green-300 border-green-600/30" },
  { value: "skipped", label: "Skipped", bar: "bg-zinc-600", chip: "bg-zinc-600/15 text-zinc-400 border-zinc-600/30" },
]

// Suggested phases; the field is free text so engagements can deviate.
export const TASK_PHASES = [
  "Planning & Scoping",
  "Reconnaissance",
  "Initial Access",
  "Lateral Movement",
  "Privilege Escalation",
  "Exfiltration",
  "Reporting",
]
