import { useState, useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { Plus, FolderOpen, Trash2, Pencil, X, Check } from "lucide-react"
import Layout from "@/components/Layout"
import DatePicker from "@/components/DatePicker"
import type { Engagement } from "@/types"
import { api } from "@/lib/api"
import { shortDate } from "@/lib/dates"

export default function DashboardPage() {
  const navigate = useNavigate()
  const [engagements, setEngagements] = useState<Engagement[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [editId, setEditId] = useState<number | null>(null)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")

  const load = async () => {
    try {
      const data = await api.getEngagements()
      setEngagements(data)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const resetForm = () => {
    setName("")
    setDescription("")
    setStartDate("")
    setEndDate("")
  }

  const handleCreate = async () => {
    if (!name.trim()) return
    await api.createEngagement({
      name: name.trim(),
      description: description.trim(),
      start_date: startDate,
      end_date: endDate || startDate,
    })
    resetForm()
    setShowCreate(false)
    load()
  }

  const handleUpdate = async (id: number) => {
    if (!name.trim()) return
    await api.updateEngagement(id, {
      name: name.trim(),
      description: description.trim(),
      start_date: startDate,
      end_date: endDate || startDate,
    })
    setEditId(null)
    resetForm()
    load()
  }

  const handleDelete = async (id: number) => {
    if (!confirm("Delete this engagement and all its findings?")) return
    await api.deleteEngagement(id)
    load()
  }

  const startEdit = (e: Engagement) => {
    setEditId(e.id)
    setName(e.name)
    setDescription(e.description)
    setStartDate(e.start_date || "")
    setEndDate(e.end_date || "")
    setShowCreate(false)
  }

  const cancelEdit = () => {
    setEditId(null)
    resetForm()
  }

  const dateFields = (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <p className="text-xs text-muted-foreground mb-1">Start</p>
        <DatePicker value={startDate} onChange={(iso) => {
          setStartDate(iso)
          if (endDate && endDate < iso) setEndDate(iso)
        }} placeholder="Kickoff" />
      </div>
      <div>
        <p className="text-xs text-muted-foreground mb-1">End</p>
        <DatePicker value={endDate} onChange={setEndDate} min={startDate || undefined} placeholder="Last day" />
      </div>
    </div>
  )

  const windowLabel = (e: Engagement) => {
    if (e.start_date && e.end_date) {
      return e.start_date === e.end_date
        ? shortDate(e.start_date)
        : `${shortDate(e.start_date)} – ${shortDate(e.end_date)}`
    }
    if (e.start_date) return `From ${shortDate(e.start_date)}`
    if (e.end_date) return `Until ${shortDate(e.end_date)}`
    return null
  }

  return (
    <Layout>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Engagements</h1>
          <p className="text-sm text-muted-foreground mt-1">Manage your pentest projects</p>
        </div>
        <button
          onClick={() => { setShowCreate(true); setEditId(null); resetForm() }}
          className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Engagement
        </button>
      </div>

      {showCreate && (
        <div className="mb-6 p-4 bg-card border border-border rounded-lg space-y-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Engagement name"
            className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            autoFocus
            onKeyDown={(e) => e.key === "Enter" && handleCreate()}
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description (optional)"
            rows={2}
            className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
          />
          {dateFields}
          <div className="flex gap-2">
            <button
              onClick={handleCreate}
              className="px-4 py-1.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium cursor-pointer"
            >
              Create
            </button>
            <button
              onClick={() => { setShowCreate(false); resetForm() }}
              className="px-4 py-1.5 border border-input rounded-lg text-sm hover:bg-accent cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Loading...</div>
      ) : engagements.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <FolderOpen className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>No engagements yet. Create one to get started.</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {engagements.map((e) => (
            <div key={e.id} className="bg-card border border-border rounded-lg p-4 hover:border-primary/30 transition-colors">
              {editId === e.id ? (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={name}
                    onChange={(ev) => setName(ev.target.value)}
                    className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    autoFocus
                    onKeyDown={(ev) => ev.key === "Enter" && handleUpdate(e.id)}
                  />
                  <textarea
                    value={description}
                    onChange={(ev) => setDescription(ev.target.value)}
                    rows={2}
                    className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
                  />
                  {dateFields}
                  <div className="flex gap-2">
                    <button onClick={() => handleUpdate(e.id)} className="p-1.5 rounded hover:bg-accent text-green-400 cursor-pointer">
                      <Check className="w-4 h-4" />
                    </button>
                    <button onClick={cancelEdit} className="p-1.5 rounded hover:bg-accent text-muted-foreground cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <div
                    className="flex-1 cursor-pointer"
                    onClick={() => navigate(`/engagements/${e.id}`)}
                  >
                    <h3 className="font-semibold text-foreground">{e.name}</h3>
                    {e.description && (
                      <p className="text-sm text-muted-foreground mt-0.5">{e.description}</p>
                    )}
                    <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                      <span>{e.finding_count || 0} findings</span>
                      {windowLabel(e) && <span>{windowLabel(e)}</span>}
                      <span>Created {new Date(e.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 ml-4">
                    <button
                      onClick={() => startEdit(e)}
                      className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(e.id)}
                      className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Layout>
  )
}
