import { useState, useEffect, useCallback } from "react"
import { useParams, useNavigate } from "react-router-dom"
import { ArrowLeft, Pencil, Copy, Download, ShieldCheck, Ticket } from "lucide-react"
import Layout from "@/components/Layout"
import EvidenceUploader from "@/components/EvidenceUploader"
import EvidenceGallery from "@/components/EvidenceGallery"
import type { Finding, Evidence } from "@/types"
import { api } from "@/lib/api"

const severityColors: Record<string, string> = {
  critical: "bg-purple-500/10 text-purple-400 border-purple-500/20",
  high: "bg-red-500/10 text-red-400 border-red-500/20",
  medium: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
  low: "bg-blue-500/10 text-blue-400 border-blue-500/20",
  informational: "bg-zinc-500/10 text-zinc-300 border-zinc-500/20",
}

const statusColors: Record<string, string> = {
  open: "bg-green-500/10 text-green-400 border-green-500/20",
  in_progress: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
  closed: "bg-zinc-500/10 text-zinc-400 border-zinc-500/20",
}

const typeLabels: Record<string, string> = {
  web: "Web",
  misconfiguration: "Misconfiguration",
  ad: "Active Directory",
  credentials: "Credentials",
  network: "Network",
  misc: "Misc",
}

export default function FindingDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const findingId = Number(id)

  const [finding, setFinding] = useState<Finding | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const data = await api.getFinding(findingId)
      setFinding(data)
    } finally {
      setLoading(false)
    }
  }, [findingId])

  useEffect(() => { load() }, [load])

  const handleEvidenceUpload = (newEvidence: Evidence[]) => {
    setFinding((prev) =>
      prev ? { ...prev, evidence: [...(prev.evidence || []), ...newEvidence] } : prev
    )
  }

  const handleEvidenceDelete = async (evidenceId: number) => {
    await api.deleteEvidence(evidenceId)
    setFinding((prev) =>
      prev ? { ...prev, evidence: (prev.evidence || []).filter((e) => e.id !== evidenceId) } : prev
    )
  }

  const copyAsJSON = async () => {
    if (!finding) return
    const data = await api.getFindingJSON(finding.id)
    await navigator.clipboard.writeText(JSON.stringify(data, null, 2))
  }

  const downloadJSON = async () => {
    if (!finding) return
    const data = await api.getFindingJSON(finding.id)
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `finding-${finding.id}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) {
    return (
      <Layout>
        <div className="text-center py-12 text-muted-foreground">Loading...</div>
      </Layout>
    )
  }

  if (!finding) {
    return (
      <Layout>
        <div className="text-center py-12 text-muted-foreground">Finding not found.</div>
      </Layout>
    )
  }

  return (
    <Layout>
      <button
        onClick={() => navigate(`/engagements/${finding.engagement_id}`)}
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Findings
      </button>

      <div className="bg-card border border-border rounded-lg p-6">
        <div className="flex items-start justify-between mb-4">
          <div className="flex-1">
            <h1 className="text-2xl font-bold">{finding.title}</h1>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              {finding.type && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-medium border bg-zinc-500/10 text-zinc-300 border-zinc-500/20">
                  {typeLabels[finding.type] || finding.type}
                </span>
              )}
              {finding.severity && (
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-medium border ${severityColors[finding.severity] || ""}`}>
                  {finding.severity.charAt(0).toUpperCase() + finding.severity.slice(1)}
                </span>
              )}
              {finding.status && (
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-medium border ${statusColors[finding.status] || ""}`}>
                  {finding.status === "in_progress" ? "In Progress" : finding.status.charAt(0).toUpperCase() + finding.status.slice(1)}
                </span>
              )}
              {finding.validated && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-medium border bg-green-500/10 text-green-400 border-green-500/20">
                  <ShieldCheck className="w-3 h-3" />
                  Validated
                </span>
              )}
              {finding.ticketed && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-medium border bg-blue-500/10 text-blue-400 border-blue-500/20">
                  <Ticket className="w-3 h-3" />
                  {finding.ticket_ref ? (
                    finding.ticket_ref.startsWith("http") ? (
                      <a href={finding.ticket_ref} target="_blank" rel="noreferrer" className="hover:underline">{finding.ticket_ref}</a>
                    ) : finding.ticket_ref
                  ) : "Ticketed"}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 ml-4">
            <button
              onClick={copyAsJSON}
              className="p-2 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
              title="Copy as JSON"
            >
              <Copy className="w-4 h-4" />
            </button>
            <button
              onClick={downloadJSON}
              className="p-2 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
              title="Download JSON"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              onClick={() => navigate(`/findings/${finding.id}/edit`)}
              className="p-2 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
              title="Edit"
            >
              <Pencil className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6 text-sm">
          <div>
            <span className="text-muted-foreground">Date:</span>
            <span className="ml-2">{finding.date}</span>
          </div>
          {finding.location && (
            <div>
              <span className="text-muted-foreground">Location:</span>
              <span className="ml-2">{finding.location}</span>
            </div>
          )}
        </div>

        {finding.notes && (
          <div className="mb-6">
            <h2 className="text-sm font-medium text-muted-foreground mb-2">Notes</h2>
            <div className="bg-secondary rounded-lg p-4 text-sm whitespace-pre-wrap">
              {finding.notes}
            </div>
          </div>
        )}

        <div>
          <h2 className="text-sm font-medium text-muted-foreground mb-3">Evidence</h2>
          <EvidenceUploader findingId={finding.id} onUpload={handleEvidenceUpload} />
          <div className="mt-4">
            <EvidenceGallery
              evidence={finding.evidence || []}
              onDelete={handleEvidenceDelete}
            />
          </div>
        </div>
      </div>
    </Layout>
  )
}
