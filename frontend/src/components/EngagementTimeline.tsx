import { useState, useEffect, useCallback } from "react"
import { FileDown } from "lucide-react"
import type { EngagementNote, Engagement } from "@/types"
import { api } from "@/lib/api"

interface EngagementTimelineProps {
  engagementId: number
  engagement: Engagement | null
}

function formatTime(dateStr: string) {
  return new Date(dateStr).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  })
}

function groupByDate(notes: EngagementNote[]): Map<string, EngagementNote[]> {
  const groups = new Map<string, EngagementNote[]>()
  for (const note of notes) {
    const key = new Date(note.created_at).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    })
    const existing = groups.get(key) || []
    existing.push(note)
    groups.set(key, existing)
  }
  return groups
}

function exportTimeline(notes: EngagementNote[], engagement: Engagement | null) {
  const sorted = [...notes].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  )
  const grouped = groupByDate(sorted)

  const title = engagement ? engagement.name : "Engagement"

  let html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Timeline - ${title}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; background: #fff; color: #111; padding: 40px; max-width: 800px; margin: 0 auto; }
  h1 { font-size: 24px; font-weight: 700; margin-bottom: 4px; }
  .subtitle { color: #666; font-size: 14px; margin-bottom: 32px; }
  .date-group { margin-bottom: 32px; }
  .date-label { font-size: 13px; font-weight: 600; color: #666; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 2px solid #e5e5e5; }
  .entry { position: relative; padding-left: 24px; margin-bottom: 16px; }
  .entry::before { content: ''; position: absolute; left: 0; top: 8px; width: 10px; height: 10px; border-radius: 50%; background: #dc2626; }
  .entry::after { content: ''; position: absolute; left: 4px; top: 22px; width: 2px; height: calc(100% - 6px); background: #e5e5e5; }
  .entry:last-child::after { display: none; }
  .entry-title { font-size: 15px; font-weight: 600; margin-bottom: 2px; }
  .entry-time { font-size: 12px; color: #999; }
  @media print { body { padding: 20px; } }
  @page { margin: 2cm; }
</style>
</head>
<body>
<h1>Timeline: ${title}</h1>
<p class="subtitle">Generated ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}</p>
`

  for (const [dateLabel, entries] of grouped) {
    html += `<div class="date-group">\n<div class="date-label">${dateLabel}</div>\n`
    for (const entry of entries) {
      const timeStr = formatTime(entry.created_at)
      const entryTitle = entry.title || "(Untitled)"
      html += `<div class="entry">\n<div class="entry-title">${escapeHtml(entryTitle)}</div>\n<div class="entry-time">${timeStr}</div>\n</div>\n`
    }
    html += `</div>\n`
  }

  html += `</body></html>`

  const blob = new Blob([html], { type: "text/html" })
  const url = URL.createObjectURL(blob)
  const win = window.open(url, "_blank")
  if (win) {
    win.addEventListener("load", () => URL.revokeObjectURL(url))
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

export default function EngagementTimeline({ engagementId, engagement }: EngagementTimelineProps) {
  const [notes, setNotes] = useState<EngagementNote[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.getEngagementNotes(engagementId)
      const timelineNotes = data.filter(n => n.show_in_timeline)
      timelineNotes.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      setNotes(timelineNotes)
    } finally {
      setLoading(false)
    }
  }, [engagementId])

  useEffect(() => { load() }, [load])

  if (loading) {
    return <div className="text-center py-12 text-muted-foreground">Loading...</div>
  }

  if (notes.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <p>No entries yet. Notes added in the Notes tab appear here as a chronological log.</p>
      </div>
    )
  }

  const grouped = groupByDate(notes)

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <p className="text-sm text-muted-foreground">{notes.length} event{notes.length !== 1 ? "s" : ""}</p>
        <button
          onClick={() => exportTimeline(notes, engagement)}
          className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg bg-card hover:bg-accent text-sm transition-colors cursor-pointer"
        >
          <FileDown className="w-4 h-4" />
          Export Log
        </button>
      </div>

      <div className="relative">
        <div className="absolute left-[19px] top-0 bottom-0 w-[2px] bg-border" />

        {Array.from(grouped.entries()).map(([dateLabel, entries]) => (
          <div key={dateLabel} className="mb-8">
            <div className="relative flex items-center mb-4">
              <div className="w-10 h-10 rounded-full bg-primary/10 border-2 border-primary flex items-center justify-center z-10">
                <span className="text-xs font-bold text-primary">
                  {new Date(entries[0].created_at).getDate()}
                </span>
              </div>
              <span className="ml-4 text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                {dateLabel}
              </span>
            </div>

            <div className="ml-[19px] pl-8 border-l-0 space-y-3">
              {entries.map((note) => (
                <div key={note.id} className="relative group">
                  <div className="absolute -left-[29px] top-2.5 w-3 h-3 rounded-full bg-primary/80 border-2 border-background z-10 group-hover:scale-125 transition-transform" />

                  <div className="bg-card border border-border rounded-lg p-4 hover:border-primary/20 transition-colors">
                    <div className="flex items-start justify-between">
                      <h3 className="font-semibold text-foreground">
                        {note.title || "(Untitled)"}
                      </h3>
                      <span className="text-xs text-muted-foreground whitespace-nowrap ml-4">
                        {formatTime(note.created_at)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
