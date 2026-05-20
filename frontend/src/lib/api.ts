const API_BASE = "/api"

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
    request<{ token: string }>("/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  getEngagements: () =>
    request<import("@/types").Engagement[]>("/engagements"),

  getEngagement: (id: number) =>
    request<import("@/types").Engagement>(`/engagements/${id}`),

  createEngagement: (data: { name: string; description: string }) =>
    request<import("@/types").Engagement>("/engagements", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateEngagement: (id: number, data: { name: string; description: string }) =>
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
