const API_BASE = "/api"

export interface TaskPayload {
  title: string
  description: string
  phase: string
  start_date: string
  end_date: string
  status: string
  assignee_ids: number[]
}

function getToken(): string | null {
  return localStorage.getItem("token")
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {}),
  }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`
  }
  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json"
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers })

  if (res.status === 401) {
    localStorage.removeItem("token")
    localStorage.removeItem("user")
    window.location.href = "/login"
    throw new Error("Unauthorized")
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }))
    throw new Error(err.error || res.statusText)
  }

  if (res.status === 204) return undefined as T
  return res.json()
}

export const api = {
  login: (username: string, password: string) =>
    request<{ token: string; user: import("@/types").User }>("/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  getMe: () => request<import("@/types").User>("/me"),

  changeOwnPassword: (currentPassword: string, newPassword: string) =>
    request<void>("/me/password", {
      method: "PUT",
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    }),

  getUsers: () => request<import("@/types").User[]>("/users"),

  createUser: (data: {
    username: string
    password: string
    display_name: string
    role: string
    initials?: string
    color?: string
  }) =>
    request<import("@/types").User>("/users", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateUser: (
    id: number,
    data: { display_name: string; role: string; initials?: string; color?: string; active?: boolean }
  ) =>
    request<import("@/types").User>(`/users/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  setUserPassword: (id: number, newPassword: string) =>
    request<void>(`/users/${id}/password`, {
      method: "PUT",
      body: JSON.stringify({ new_password: newPassword }),
    }),

  deleteUser: (id: number) => request<void>(`/users/${id}`, { method: "DELETE" }),

  getEngagementMembers: (engagementId: number) =>
    request<import("@/types").User[]>(`/engagements/${engagementId}/members`),

  setEngagementMembers: (engagementId: number, userIds: number[]) =>
    request<import("@/types").User[]>(`/engagements/${engagementId}/members`, {
      method: "PUT",
      body: JSON.stringify({ user_ids: userIds }),
    }),

  // Large scans are parsed in the background; the response only confirms the
  // upload landed and returns job IDs to poll for progress.
  uploadNmapScans: async (engagementId: number, files: FileList | File[]) => {
    const formData = new FormData()
    for (const file of files) {
      formData.append("files", file)
    }
    return request<{
      queued: { job_id: number; file: string; bytes: number }[]
      errors?: { file: string; error: string }[]
    }>(`/engagements/${engagementId}/nmap/scans`, { method: "POST", body: formData })
  },

  getEngagementFiles: (engagementId: number) =>
    request<import("@/types").EngagementFile[]>(`/engagements/${engagementId}/files`),

  uploadEngagementFiles: async (
    engagementId: number,
    files: FileList | File[],
    meta: { category: string; description: string },
  ) => {
    const formData = new FormData()
    for (const file of files) {
      formData.append("files", file)
    }
    formData.append("category", meta.category)
    formData.append("description", meta.description)
    return request<{
      uploaded: import("@/types").EngagementFile[]
      errors?: { file: string; error: string }[]
    }>(`/engagements/${engagementId}/files`, { method: "POST", body: formData })
  },

  updateEngagementFile: (engagementId: number, fileId: number, meta: { category: string; description: string }) =>
    request<import("@/types").EngagementFile>(`/engagements/${engagementId}/files/${fileId}`, {
      method: "PUT",
      body: JSON.stringify(meta),
    }),

  deleteEngagementFile: (engagementId: number, fileId: number) =>
    request<void>(`/engagements/${engagementId}/files/${fileId}`, { method: "DELETE" }),

  engagementFileDownloadUrl: (engagementId: number, fileId: number) =>
    `${API_BASE}/engagements/${engagementId}/files/${fileId}/download`,

  // Reads at most maxBytes from a download URL via a Range request, so
  // previewing a multi-gigabyte log only transfers the head of it.
  fetchTextPreview: async (url: string, maxBytes: number) => {
    const token = getToken()
    const headers: Record<string, string> = { Range: `bytes=0-${maxBytes - 1}` }
    if (token) headers["Authorization"] = `Bearer ${token}`
    const res = await fetch(url, { headers })
    // Range not satisfiable only happens for an empty file.
    if (res.status === 416) return { text: "", truncated: false }
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }))
      throw new Error(err.error || res.statusText)
    }
    const buf = await res.arrayBuffer()
    const total = Number(res.headers.get("Content-Range")?.split("/")[1] ?? buf.byteLength)
    const bytes = buf.byteLength > maxBytes ? buf.slice(0, maxBytes) : buf
    return {
      text: new TextDecoder("utf-8").decode(bytes),
      truncated: total > bytes.byteLength,
    }
  },

  getNmapImportJobs: (engagementId: number) =>
    request<import("@/types").NmapImportJob[]>(`/engagements/${engagementId}/nmap/jobs`),

  dismissNmapImportJob: (engagementId: number, jobId: number) =>
    request<void>(`/engagements/${engagementId}/nmap/jobs/${jobId}`, { method: "DELETE" }),

  getNmapScans: (engagementId: number, page = 1, limit = 5) =>
    request<import("@/types").PaginatedResponse<import("@/types").NmapScan>>(
      `/engagements/${engagementId}/nmap/scans?page=${page}&limit=${limit}`
    ),

  getNmapHosts: (engagementId: number, params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString()
    return request<import("@/types").PaginatedResponse<import("@/types").NmapHostRow>>(
      `/engagements/${engagementId}/nmap/hosts?${qs}`
    )
  },

  // Script output can be tens of kilobytes per port, so it is left out of the
  // table response and fetched only when a row is expanded.
  getNmapPortDetail: (engagementId: number, portId: number) =>
    request<{ script_output: string }>(
      `/engagements/${engagementId}/nmap/ports/${portId}/detail`
    ),

  searchNmapHosts: (engagementId: number, query: string) =>
    request<import("@/types").NmapHostSuggestion[]>(
      `/engagements/${engagementId}/nmap/host-search?q=${encodeURIComponent(query)}`
    ),

  deleteNmapScan: (engagementId: number, scanId: number) =>
    request<void>(`/engagements/${engagementId}/nmap/scans/${scanId}`, { method: "DELETE" }),

  nmapRawUrl: (engagementId: number, scanId: number) =>
    `${API_BASE}/engagements/${engagementId}/nmap/scans/${scanId}/raw`,

  getNmapFacets: (engagementId: number) =>
    request<import("@/types").NmapFacets>(`/engagements/${engagementId}/nmap/facets`),

  getNmapPorts: (engagementId: number, params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString()
    return request<import("@/types").PaginatedResponse<import("@/types").NmapPortRow>>(
      `/engagements/${engagementId}/nmap/ports?${qs}`
    )
  },

  // Exports honour the active filters, so the download matches what's on screen.
  exportNmapData: async (
    engagementId: number,
    params: Record<string, string>,
    format: "csv" | "json" | "targets" | "hosts"
  ) => {
    const qs = new URLSearchParams({ ...params, format }).toString()
    const token = getToken()
    const res = await fetch(`${API_BASE}/engagements/${engagementId}/nmap/export?${qs}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) throw new Error("Export failed")

    const extensions = { csv: "csv", json: "json", targets: "txt", hosts: "txt" }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `nmap-${format}-engagement-${engagementId}.${extensions[format]}`
    a.click()
    URL.revokeObjectURL(url)
  },

  getTimelineTasks: (engagementId: number) =>
    request<import("@/types").TimelineTask[]>(`/engagements/${engagementId}/tasks`),

  createTimelineTask: (engagementId: number, data: TaskPayload) =>
    request<import("@/types").TimelineTask>(`/engagements/${engagementId}/tasks`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateTimelineTask: (engagementId: number, taskId: number, data: TaskPayload) =>
    request<void>(`/engagements/${engagementId}/tasks/${taskId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  deleteTimelineTask: (engagementId: number, taskId: number) =>
    request<void>(`/engagements/${engagementId}/tasks/${taskId}`, { method: "DELETE" }),

  reorderTimelineTasks: (engagementId: number, orderedIds: number[]) =>
    request<void>(`/engagements/${engagementId}/task-order`, {
      method: "PUT",
      body: JSON.stringify({ ordered_ids: orderedIds }),
    }),

  exportScheduleJSON: async (engagementId: number, filename: string) => {
    const token = getToken()
    const res = await fetch(`${API_BASE}/engagements/${engagementId}/schedule`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) throw new Error("Export failed")
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  },

  importScheduleJSON: (
    engagementId: number,
    data: {
      mode: "replace" | "append"
      anchor_date?: string
      schedule: import("@/types").ScheduleDocument
    }
  ) =>
    request<import("@/types").ScheduleImportResult>(
      `/engagements/${engagementId}/schedule/import`,
      { method: "POST", body: JSON.stringify(data) }
    ),

  getScheduleSpec: async () => {
    const token = getToken()
    const res = await fetch(`${API_BASE}/schedule-spec`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) throw new Error("Could not load spec")
    return res.text()
  },

  downloadScheduleExample: async () => {
    const token = getToken()
    const res = await fetch(`${API_BASE}/schedule-example`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) throw new Error("Could not load example")
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "schedule-template.example.json"
    a.click()
    URL.revokeObjectURL(url)
  },

  getEngagements: () =>
    request<import("@/types").Engagement[]>("/engagements"),

  getEngagement: (id: number) =>
    request<import("@/types").Engagement>(`/engagements/${id}`),

  createEngagement: (data: {
    name: string
    description: string
    start_date?: string
    end_date?: string
  }) =>
    request<import("@/types").Engagement>("/engagements", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateEngagement: (id: number, data: {
    name: string
    description: string
    start_date?: string
    end_date?: string
  }) =>
    request<import("@/types").Engagement>(`/engagements/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  deleteEngagement: (id: number) =>
    request<void>(`/engagements/${id}`, { method: "DELETE" }),

  getEngagementNotes: (engagementId: number) =>
    request<import("@/types").EngagementNote[]>(`/engagements/${engagementId}/notes`),

  createEngagementNote: (engagementId: number, title: string, content: string, showInTimeline = true) =>
    request<import("@/types").EngagementNote>(`/engagements/${engagementId}/notes`, {
      method: "POST",
      body: JSON.stringify({ title, content, show_in_timeline: showInTimeline }),
    }),

  updateEngagementNote: (engagementId: number, noteId: number, title: string, content: string, showInTimeline = true) =>
    request<void>(`/engagements/${engagementId}/notes/${noteId}`, {
      method: "PUT",
      body: JSON.stringify({ title, content, show_in_timeline: showInTimeline }),
    }),

  deleteEngagementNote: (engagementId: number, noteId: number) =>
    request<void>(`/engagements/${engagementId}/notes/${noteId}`, { method: "DELETE" }),

  uploadNoteAttachment: async (engagementId: number, noteId: number, files: FileList | File[]) => {
    const formData = new FormData()
    for (const file of files) {
      formData.append("files", file)
    }
    const resp = await request<{ uploaded: import("@/types").NoteAttachment[]; errors?: { file: string; error: string }[] }>(
      `/engagements/${engagementId}/notes/${noteId}/attachments`,
      { method: "POST", body: formData }
    )
    if (resp.errors?.length) {
      const msgs = resp.errors.map(e => `${e.file}: ${e.error}`).join("\n")
      alert(`Some files failed to upload:\n${msgs}`)
    }
    return resp.uploaded || []
  },

  deleteNoteAttachment: (id: number) =>
    request<void>(`/note-attachments/${id}`, { method: "DELETE" }),

  noteAttachmentDownloadUrl: (id: number) => `${API_BASE}/note-attachments/${id}/download`,

  exportFindingsCSV: async (engagementId: number) => {
    const token = getToken()
    const res = await fetch(`${API_BASE}/engagements/${engagementId}/findings/csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) throw new Error("Export failed")
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `findings-engagement-${engagementId}.csv`
    a.click()
    URL.revokeObjectURL(url)
  },

  getFindings: (engagementId: number, params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString()
    return request<import("@/types").PaginatedResponse<import("@/types").Finding>>(
      `/engagements/${engagementId}/findings?${qs}`
    )
  },

  createFinding: (engagementId: number, data: Partial<import("@/types").Finding>) =>
    request<import("@/types").Finding>(`/engagements/${engagementId}/findings`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  createFindingFromTemplate: (engagementId: number, templateId: string) =>
    request<import("@/types").Finding>(`/engagements/${engagementId}/findings/from-template`, {
      method: "POST",
      body: JSON.stringify({ template_id: templateId }),
    }),

  getFinding: (id: number) =>
    request<import("@/types").Finding>(`/findings/${id}`),

  updateFinding: (id: number, data: Partial<import("@/types").Finding>) =>
    request<import("@/types").Finding>(`/findings/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  deleteFinding: (id: number) =>
    request<void>(`/findings/${id}`, { method: "DELETE" }),

  getFindingJSON: (id: number) =>
    request<import("@/types").Finding>(`/findings/${id}/json`),

  uploadEvidence: async (findingId: number, files: FileList | File[]) => {
    const formData = new FormData()
    for (const file of files) {
      formData.append("files", file)
    }
    const resp = await request<{ uploaded: import("@/types").Evidence[]; errors?: { file: string; error: string }[] }>(`/findings/${findingId}/evidence`, {
      method: "POST",
      body: formData,
    })
    if (resp.errors?.length) {
      const msgs = resp.errors.map(e => `${e.file}: ${e.error}`).join("\n")
      alert(`Some files failed to upload:\n${msgs}`)
    }
    return resp.uploaded || []
  },

  deleteEvidence: (id: number) =>
    request<void>(`/evidence/${id}`, { method: "DELETE" }),

  getTemplates: () =>
    request<import("@/types").FindingTemplate[]>("/templates"),

  evidenceDownloadUrl: (id: number) => `${API_BASE}/evidence/${id}/download`,

  getTestPlan: (engagementId: number) =>
    request<import("@/types").TestPlan>(`/engagements/${engagementId}/test-plan`),

  updateTestPlan: (engagementId: number, content: string) =>
    request<void>(`/engagements/${engagementId}/test-plan`, {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),
}
