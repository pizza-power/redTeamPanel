import { useState, useEffect, useCallback } from "react"
import { Pencil, Save, X } from "lucide-react"
import ReactMarkdown from "react-markdown"
import { api } from "@/lib/api"

interface EngagementTestPlanProps {
  engagementId: number
}

export default function EngagementTestPlan({ engagementId }: EngagementTestPlanProps) {
  const [content, setContent] = useState("")
  const [draft, setDraft] = useState("")
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const tp = await api.getTestPlan(engagementId)
      setContent(tp.content || "")
    } finally {
      setLoading(false)
    }
  }, [engagementId])

  useEffect(() => { load() }, [load])

  const startEdit = () => {
    setDraft(content)
    setEditing(true)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await api.updateTestPlan(engagementId, draft)
      setContent(draft)
      setEditing(false)
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    setEditing(false)
    setDraft("")
  }

  if (loading) {
    return <div className="text-center py-12 text-muted-foreground">Loading...</div>
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-muted-foreground">
          {editing ? "Editing test plan (Markdown supported)" : "Test plan"}
        </p>
        {!editing ? (
          <button
            onClick={startEdit}
            className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg bg-card hover:bg-accent text-sm transition-colors cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
            Edit
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? "Saving..." : "Save"}
            </button>
            <button
              onClick={handleCancel}
              className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg hover:bg-accent text-sm transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
              Cancel
            </button>
          </div>
        )}
      </div>

      {editing ? (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={20}
          autoFocus
          className="w-full px-4 py-3 bg-secondary border border-input rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-y font-mono text-sm"
          placeholder={"# Test Plan\n\n## Phase 1: Reconnaissance\n- [ ] External enumeration\n- [ ] DNS analysis\n\n## Phase 2: Initial Access\n- [ ] Password spraying\n- [ ] Phishing assessment\n\n## Phase 3: Internal\n- [ ] Kerberoasting\n- [ ] LLMNR/NBT-NS poisoning"}
        />
      ) : content ? (
        <div className="bg-card border border-border rounded-lg p-6 prose prose-invert prose-sm max-w-none
          prose-headings:text-foreground prose-p:text-muted-foreground prose-strong:text-foreground
          prose-ul:text-muted-foreground prose-ol:text-muted-foreground prose-li:text-muted-foreground
          prose-a:text-primary prose-code:text-foreground prose-code:bg-secondary prose-code:px-1 prose-code:rounded
          prose-pre:bg-secondary prose-pre:border prose-pre:border-border
          prose-hr:border-border prose-blockquote:border-border prose-blockquote:text-muted-foreground
          prose-th:text-foreground prose-td:text-muted-foreground">
          <ReactMarkdown>{content}</ReactMarkdown>
        </div>
      ) : (
        <div className="text-center py-12 text-muted-foreground">
          <p>No test plan yet. Click Edit to create one.</p>
          <p className="text-xs mt-2">Supports Markdown: headings, lists, checkboxes, code blocks, etc.</p>
        </div>
      )}
    </div>
  )
}
