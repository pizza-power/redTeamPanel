import { useNavigate } from "react-router-dom"
import { Copy, Download, Trash2, ShieldCheck, Ticket } from "lucide-react"
import type { Finding } from "@/types"
import { api } from "@/lib/api"

interface FindingsTableProps {
  findings: Finding[]
  onDelete: (id: number) => void
}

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
  misconfiguration: "Misconfig",
  ad: "AD",
  credentials: "Creds",
  network: "Network",
  misc: "Misc",
}

function Badge({ text, colors }: { text: string; colors: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${colors}`}>
      {text}
    </span>
  )
}

export default function FindingsTable({ findings, onDelete }: FindingsTableProps) {
  const navigate = useNavigate()

  const copyAsJSON = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      const data = await api.getFindingJSON(id)
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2))
    } catch {
      // fallback: silently fail
    }
  }

  const downloadJSON = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      const data = await api.getFindingJSON(id)
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `finding-${id}.json`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      // silently fail
    }
  }

  if (findings.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        No findings yet. Add one to get started.
      </div>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th className="pb-3 font-medium">Title</th>
            <th className="pb-3 font-medium">Type</th>
            <th className="pb-3 font-medium">Severity</th>
            <th className="pb-3 font-medium">Status</th>
            <th className="pb-3 font-medium">Date</th>
            <th className="pb-3 font-medium">Location</th>
            <th className="pb-3 font-medium text-center">Validated</th>
            <th className="pb-3 font-medium text-center">Ticketed</th>
            <th className="pb-3 font-medium text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {findings.map((f) => (
            <tr
              key={f.id}
              onClick={() => navigate(`/findings/${f.id}`)}
              className="border-b border-border/50 hover:bg-card/50 cursor-pointer transition-colors"
            >
              <td className="py-3 pr-4 font-medium text-foreground max-w-xs truncate">{f.title}</td>
              <td className="py-3 pr-4">
                {f.type && <Badge text={typeLabels[f.type] || f.type} colors="bg-zinc-500/10 text-zinc-300 border-zinc-500/20" />}
              </td>
              <td className="py-3 pr-4">
                {f.severity && <Badge text={f.severity} colors={severityColors[f.severity] || ""} />}
              </td>
              <td className="py-3 pr-4">
                {f.status && (
                  <Badge
                    text={f.status === "in_progress" ? "In Progress" : f.status.charAt(0).toUpperCase() + f.status.slice(1)}
                    colors={statusColors[f.status] || ""}
                  />
                )}
              </td>
              <td className="py-3 pr-4 text-muted-foreground">{f.date}</td>
              <td className="py-3 pr-4 text-muted-foreground max-w-[150px] truncate">{f.location}</td>
              <td className="py-3 pr-4 text-center">
                {f.validated && <ShieldCheck className="w-4 h-4 text-green-400 inline-block" />}
              </td>
              <td className="py-3 pr-4 text-center">
                {f.ticketed && (
                  <span className="inline-flex items-center gap-1">
                    <Ticket className="w-4 h-4 text-blue-400" />
                    {f.ticket_ref && (
                      f.ticket_ref.startsWith("http") ? (
                        <a href={f.ticket_ref} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-xs text-blue-400 hover:underline">{f.ticket_ref.length > 20 ? f.ticket_ref.slice(0, 20) + "..." : f.ticket_ref}</a>
                      ) : (
                        <span className="text-xs text-muted-foreground">{f.ticket_ref}</span>
                      )
                    )}
                  </span>
                )}
              </td>
              <td className="py-3 text-right">
                <div className="flex items-center justify-end gap-1">
                  <button
                    onClick={(e) => copyAsJSON(f.id, e)}
                    className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                    title="Copy as JSON"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={(e) => downloadJSON(f.id, e)}
                    className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                    title="Download JSON"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      if (confirm("Delete this finding?")) onDelete(f.id)
                    }}
                    className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-red-400 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
