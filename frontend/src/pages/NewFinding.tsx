import { useState, useEffect } from "react"
import { useParams, useNavigate } from "react-router-dom"
import { ArrowLeft } from "lucide-react"
import Layout from "@/components/Layout"
import { FINDING_TYPES, SEVERITIES, STATUSES } from "@/types"
import { api } from "@/lib/api"

export default function NewFinding() {
  const params = useParams()
  const navigate = useNavigate()

  const isEdit = !!params.id
  const findingId = params.id ? Number(params.id) : null
  const engagementId = params.engagementId ? Number(params.engagementId) : null

  const [title, setTitle] = useState("")
  const [date, setDate] = useState(new Date().toISOString().split("T")[0])
  const [type, setType] = useState("")
  const [severity, setSeverity] = useState("")
  const [status, setStatus] = useState("open")
  const [notes, setNotes] = useState("")
  const [location, setLocation] = useState("")
  const [validated, setValidated] = useState(false)
  const [ticketed, setTicketed] = useState(false)
  const [ticketRef, setTicketRef] = useState("")
  const [saving, setSaving] = useState(false)
  const [returnEngagementId, setReturnEngagementId] = useState<number | null>(engagementId)

  useEffect(() => {
    if (isEdit && findingId) {
      api.getFinding(findingId).then((f) => {
        setTitle(f.title)
        setDate(f.date)
        setType(f.type)
        setSeverity(f.severity)
        setStatus(f.status)
        setNotes(f.notes)
        setLocation(f.location)
        setValidated(f.validated)
        setTicketed(f.ticketed)
        setTicketRef(f.ticket_ref || "")
        setReturnEngagementId(f.engagement_id)
      })
    }
  }, [isEdit, findingId])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !date) return
    setSaving(true)
    try {
      const payload = { title: title.trim(), date, type, severity, status, notes, location, validated, ticketed, ticket_ref: ticketRef }
      if (isEdit && findingId) {
        await api.updateFinding(findingId, payload)
        navigate(`/findings/${findingId}`)
      } else if (engagementId) {
        const created = await api.createFinding(engagementId, payload)
        navigate(`/findings/${created.id}`)
      }
    } catch (err) {
      console.error("Save failed:", err)
    } finally {
      setSaving(false)
    }
  }

  const backPath = isEdit && findingId
    ? `/findings/${findingId}`
    : returnEngagementId
    ? `/engagements/${returnEngagementId}`
    : "/"

  return (
    <Layout>
      <button
        onClick={() => navigate(backPath)}
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      <div className="bg-card border border-border rounded-lg p-6 max-w-3xl">
        <h1 className="text-xl font-bold mb-6">{isEdit ? "Edit Finding" : "New Finding"}</h1>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-muted-foreground mb-1.5">
              Title <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="Finding title"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1.5">
                Date <span className="text-red-400">*</span>
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1.5">
                Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
              >
                <option value="">Select type...</option>
                {FINDING_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1.5">
                Severity
              </label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
              >
                <option value="">Select severity...</option>
                {SEVERITIES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
              >
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-muted-foreground mb-1.5">
              Location
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="e.g., 192.168.1.0/24, https://target.com/admin"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-muted-foreground mb-1.5">
              Notes
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={6}
              className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-y"
              placeholder="Detailed notes, steps to reproduce, impact..."
            />
          </div>

          <div className="flex items-center gap-6">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={validated}
                onChange={(e) => setValidated(e.target.checked)}
                className="w-4 h-4 rounded border-input bg-secondary accent-primary"
              />
              <span className="text-sm text-muted-foreground">Validated</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={ticketed}
                onChange={(e) => setTicketed(e.target.checked)}
                className="w-4 h-4 rounded border-input bg-secondary accent-primary"
              />
              <span className="text-sm text-muted-foreground">Ticketed</span>
            </label>
          </div>

          {ticketed && (
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-1.5">
                Ticket Reference
              </label>
              <input
                type="text"
                value={ticketRef}
                onChange={(e) => setTicketRef(e.target.value)}
                className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="e.g., JIRA-1234 or https://jira.company.com/browse/JIRA-1234"
              />
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={saving || !title.trim() || !date}
              className="px-6 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Saving..." : isEdit ? "Update Finding" : "Create Finding"}
            </button>
            <button
              type="button"
              onClick={() => navigate(backPath)}
              className="px-6 py-2 border border-input rounded-lg text-sm hover:bg-accent cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </Layout>
  )
}
