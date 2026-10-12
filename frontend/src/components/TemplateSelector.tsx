import { useState, useEffect } from "react"
import { FileStack, X } from "lucide-react"
import type { FindingTemplate } from "@/types"
import { api } from "@/lib/api"

interface TemplateSelectorProps {
  engagementId: number
  onCreated: () => void
}

export default function TemplateSelector({ engagementId, onCreated }: TemplateSelectorProps) {
  const [open, setOpen] = useState(false)
  const [templates, setTemplates] = useState<FindingTemplate[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (open && templates.length === 0) {
      api.getTemplates().then(setTemplates)
    }
  }, [open, templates.length])

  const handleSelect = async (templateId: string) => {
    setLoading(true)
    try {
      await api.createFindingFromTemplate(engagementId, templateId)
      onCreated()
      setOpen(false)
    } catch (err) {
      console.error("Failed to create from template:", err)
    } finally {
      setLoading(false)
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg bg-card hover:bg-accent text-sm transition-colors cursor-pointer"
      >
        <FileStack className="w-4 h-4" />
        From Template
      </button>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[80vh] overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-lg font-semibold">Select a Template</h2>
          <button onClick={() => setOpen(false)} className="p-1 hover:bg-accent rounded cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-4 max-h-[60vh] space-y-2">
          {templates.map((t) => (
            <button
              key={t.id}
              onClick={() => handleSelect(t.id)}
              disabled={loading}
              className="w-full text-left p-3 rounded-lg border border-border hover:bg-accent/50 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="font-medium">{t.title}</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs px-2 py-0.5 rounded bg-zinc-500/10 text-zinc-300 border border-zinc-500/20">
                    {t.type}
                  </span>
                  {t.severity && (
                    <span className={`text-xs px-2 py-0.5 rounded border ${
                      t.severity === "critical"
                        ? "bg-purple-500/10 text-purple-400 border-purple-500/20"
                        : t.severity === "high"
                        ? "bg-red-500/10 text-red-400 border-red-500/20"
                        : t.severity === "medium"
                        ? "bg-yellow-500/10 text-yellow-400 border-yellow-500/20"
                        : t.severity === "low"
                        ? "bg-blue-500/10 text-blue-400 border-blue-500/20"
                        : "bg-zinc-500/10 text-zinc-300 border-zinc-500/20"
                    }`}>
                      {t.severity}
                    </span>
                  )}
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{t.notes}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
