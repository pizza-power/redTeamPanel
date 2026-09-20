import { useState, useEffect, useCallback, useRef, type FormEvent } from "react"
import {
  Plus, Trash2, Pencil, Check, X, Users, FileDown,
  ChevronUp, ChevronDown, CalendarDays, Upload, Copy, FileJson,
} from "lucide-react"
import type { TimelineTask, User, Engagement, ScheduleDocument } from "@/types"
import { TASK_STATUSES, TASK_PHASES } from "@/types"
import { api, type TaskPayload } from "@/lib/api"
import Avatar, { AvatarStack } from "@/components/Avatar"
import DatePicker from "@/components/DatePicker"
import {
  parseDate, toISO, addDays, shiftISO, dayDiff, today, shortDate,
} from "@/lib/dates"

interface EngagementScheduleProps {
  engagementId: number
  engagement: Engagement | null
  onEngagementChange?: (e: Engagement) => void
}

const DAY_WIDTH = 34
const LEFT_COL = "w-[22rem] min-w-[22rem]"
const UNPHASED = "Unphased"

function statusMeta(status: string) {
  return TASK_STATUSES.find((s) => s.value === status) || TASK_STATUSES[0]
}

function groupByPhase(tasks: TimelineTask[]) {
  const groups: { phase: string; tasks: TimelineTask[] }[] = []
  for (const t of tasks) {
    const phase = t.phase || UNPHASED
    let group = groups.find((g) => g.phase === phase)
    if (!group) {
      group = { phase, tasks: [] }
      groups.push(group)
    }
    group.tasks.push(t)
  }
  return groups
}

function exportStatusReport(
  tasks: TimelineTask[],
  engagement: Engagement | null,
  counts: Record<string, number>
) {
  const title = engagement ? engagement.name : "Engagement"
  const groups = groupByPhase(tasks)
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

  let html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Status Report - ${esc(title)}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; background: #fff; color: #111; padding: 40px; max-width: 900px; margin: 0 auto; }
  h1 { font-size: 24px; font-weight: 700; margin-bottom: 4px; }
  .subtitle { color: #666; font-size: 14px; margin-bottom: 24px; }
  .summary { display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 32px; padding: 12px 16px; background: #f7f7f7; border-radius: 8px; font-size: 13px; }
  .summary span { color: #444; }
  .summary b { color: #111; }
  h2 { font-size: 13px; font-weight: 600; color: #666; text-transform: uppercase; letter-spacing: 0.5px; margin: 24px 0 8px; padding-bottom: 6px; border-bottom: 2px solid #e5e5e5; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { text-align: left; font-weight: 600; color: #666; padding: 6px 8px; border-bottom: 1px solid #e5e5e5; }
  td { padding: 7px 8px; border-bottom: 1px solid #f0f0f0; vertical-align: top; }
  .status { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; background: #eee; color: #333; white-space: nowrap; }
  .desc { color: #666; font-size: 12px; margin-top: 2px; }
  .dates { white-space: nowrap; color: #444; }
  @media print { body { padding: 20px; } }
  @page { margin: 2cm; }
</style>
</head>
<body>
<h1>Status Report: ${esc(title)}</h1>
<p class="subtitle">Generated ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}</p>
<div class="summary">
`
  for (const s of TASK_STATUSES) {
    html += `<span>${s.label}: <b>${counts[s.value] || 0}</b></span>\n`
  }
  html += `<span>Total: <b>${tasks.length}</b></span>\n</div>\n`

  for (const group of groups) {
    html += `<h2>${esc(group.phase)}</h2>\n<table>\n<tr><th>Task</th><th>Owners</th><th>Dates</th><th>Status</th></tr>\n`
    for (const t of group.tasks) {
      const owners = t.assignees.length
        ? t.assignees.map((a) => esc(a.display_name || a.username)).join(", ")
        : "&mdash;"
      const dates = t.start_date
        ? t.start_date === t.end_date
          ? shortDate(t.start_date)
          : `${shortDate(t.start_date)} &ndash; ${shortDate(t.end_date)}`
        : "&mdash;"
      html += `<tr><td><strong>${esc(t.title)}</strong>`
      if (t.description) html += `<div class="desc">${esc(t.description)}</div>`
      html += `</td><td>${owners}</td><td class="dates">${dates}</td><td><span class="status">${statusMeta(t.status).label}</span></td></tr>\n`
    }
    html += `</table>\n`
  }

  html += `</body></html>`

  const blob = new Blob([html], { type: "text/html" })
  const url = URL.createObjectURL(blob)
  const win = window.open(url, "_blank")
  if (win) {
    win.addEventListener("load", () => URL.revokeObjectURL(url))
  }
}

interface TaskFormValues {
  title: string
  description: string
  phase: string
  start_date: string
  end_date: string
  status: string
  assignee_ids: number[]
}

function emptyForm(): TaskFormValues {
  const iso = toISO(today())
  return {
    title: "",
    description: "",
    phase: "",
    start_date: iso,
    end_date: iso,
    status: "planned",
    assignee_ids: [],
  }
}

function TaskForm({
  values,
  onChange,
  onSubmit,
  onCancel,
  assignable,
  saving,
  submitLabel,
}: {
  values: TaskFormValues
  onChange: (v: TaskFormValues) => void
  onSubmit: (e: FormEvent) => void
  onCancel: () => void
  assignable: User[]
  saving: boolean
  submitLabel: string
}) {
  const set = <K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) =>
    onChange({ ...values, [key]: value })

  const toggleAssignee = (id: number) =>
    set(
      "assignee_ids",
      values.assignee_ids.includes(id)
        ? values.assignee_ids.filter((a) => a !== id)
        : [...values.assignee_ids, id]
    )

  return (
    <form onSubmit={onSubmit} className="bg-secondary/50 border border-border rounded-lg p-4 space-y-3">
      <input
        value={values.title}
        onChange={(e) => set("title", e.target.value)}
        placeholder="Task title (e.g. Kerberoasting against acme.local)"
        required
        autoFocus
        className="w-full px-3 py-2 bg-card border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
      />
      <textarea
        value={values.description}
        onChange={(e) => set("description", e.target.value)}
        rows={2}
        placeholder="Details (optional)..."
        className="w-full px-3 py-2 bg-card border border-input rounded-lg text-sm resize-y focus:outline-none focus:ring-2 focus:ring-ring"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Phase</span>
          <input
            list="task-phases"
            value={values.phase}
            onChange={(e) => set("phase", e.target.value)}
            placeholder="Reconnaissance"
            className="px-3 py-2 bg-card border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <datalist id="task-phases">
            {TASK_PHASES.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>

        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Start</span>
          <DatePicker
            value={values.start_date}
            placeholder="No start date"
            onChange={(start) => {
              // Dragging the start past the end would invert the range.
              const end = values.end_date && start && values.end_date < start ? start : values.end_date
              onChange({ ...values, start_date: start, end_date: end })
            }}
          />
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">End</span>
          <DatePicker
            value={values.end_date}
            min={values.start_date || undefined}
            placeholder="No end date"
            onChange={(end) => set("end_date", end)}
          />
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Status</span>
          <select
            value={values.status}
            onChange={(e) => set("status", e.target.value)}
            className="px-3 py-2 bg-card border border-input rounded-lg text-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {TASK_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div>
        <span className="text-xs text-muted-foreground">Assigned to</span>
        {assignable.length === 0 ? (
          <p className="text-xs text-muted-foreground/70 mt-1.5">
            No teammates available. Add accounts on the Team page first.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2 mt-1.5">
            {assignable.map((u) => {
              const selected = values.assignee_ids.includes(u.id)
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => toggleAssignee(u.id)}
                  className={`flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border text-xs transition-colors cursor-pointer ${
                    selected
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-input bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Avatar user={u} size="sm" />
                  {u.display_name || u.username}
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-1.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium disabled:opacity-50 cursor-pointer"
        >
          {saving ? "Saving..." : submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-1.5 border border-input rounded-lg text-sm hover:bg-accent cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}

export default function EngagementSchedule({ engagementId, engagement, onEngagementChange }: EngagementScheduleProps) {
  const [tasks, setTasks] = useState<TimelineTask[]>([])
  const [members, setMembers] = useState<User[]>([])
  const [allUsers, setAllUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)

  const [showNew, setShowNew] = useState(false)
  const [newValues, setNewValues] = useState<TaskFormValues>(emptyForm)

  const [editId, setEditId] = useState<number | null>(null)
  const [editValues, setEditValues] = useState<TaskFormValues>(emptyForm)

  const [showStaffing, setShowStaffing] = useState(false)
  const [showTemplate, setShowTemplate] = useState(false)
  const [importMode, setImportMode] = useState<"replace" | "append">("replace")
  const [anchorDate, setAnchorDate] = useState("")
  const [importing, setImporting] = useState(false)
  const [warnings, setWarnings] = useState<string[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Bar dragging. The origin is a ref because pointermove fires far too often
  // to re-run an effect, while the preview is state so the bar re-renders.
  type DragMode = "start" | "end" | "move"
  const dragOrigin = useRef<{
    taskId: number
    mode: DragMode
    originX: number
    origStart: string
    origEnd: string
  } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [preview, setPreview] = useState<{ taskId: number; start: string; end: string } | null>(null)
  const previewRef = useRef(preview)
  const tasksRef = useRef<TimelineTask[]>([])

  const applyPreview = (p: { taskId: number; start: string; end: string } | null) => {
    previewRef.current = p
    setPreview(p)
  }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [taskList, memberList, userList] = await Promise.all([
        api.getTimelineTasks(engagementId),
        api.getEngagementMembers(engagementId),
        api.getUsers(),
      ])
      setTasks(taskList)
      setMembers(memberList)
      setAllUsers(userList)
    } finally {
      setLoading(false)
    }
  }, [engagementId])

  useEffect(() => { load() }, [load])

  useEffect(() => { tasksRef.current = tasks }, [tasks])

  const commitDates = useCallback(
    async (taskId: number, start: string, end: string) => {
      const task = tasksRef.current.find((t) => t.id === taskId)
      if (!task) return

      // Show the new position immediately; the request only persists it.
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, start_date: start, end_date: end } : t))
      )
      try {
        await api.updateTimelineTask(engagementId, taskId, {
          title: task.title,
          description: task.description,
          phase: task.phase,
          start_date: start,
          end_date: end,
          status: task.status,
          assignee_ids: task.assignees.map((a) => a.id),
        })
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to move task")
        load()
      }
    },
    [engagementId, load]
  )

  useEffect(() => {
    if (!dragging) return

    const onMove = (e: PointerEvent) => {
      const origin = dragOrigin.current
      if (!origin) return

      const delta = Math.round((e.clientX - origin.originX) / DAY_WIDTH)
      let start = origin.origStart
      let end = origin.origEnd

      if (origin.mode === "move") {
        start = shiftISO(origin.origStart, delta)
        end = shiftISO(origin.origEnd, delta)
      } else if (origin.mode === "start") {
        // ISO date strings compare chronologically, so clamping is a plain
        // string comparison against the opposite edge.
        start = shiftISO(origin.origStart, delta)
        if (start > end) start = end
      } else {
        end = shiftISO(origin.origEnd, delta)
        if (end < start) end = start
      }

      applyPreview({ taskId: origin.taskId, start, end })
    }

    const onUp = () => {
      const origin = dragOrigin.current
      const result = previewRef.current
      setDragging(false)
      dragOrigin.current = null
      applyPreview(null)

      if (!origin || !result) return
      if (result.start === origin.origStart && result.end === origin.origEnd) return
      commitDates(origin.taskId, result.start, result.end)
    }

    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onUp)
    return () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onUp)
    }
  }, [dragging, commitDates])

  const beginDrag = (e: React.PointerEvent, task: TimelineTask, mode: DragMode) => {
    if (!task.start_date || !task.end_date) return
    e.preventDefault()
    e.stopPropagation()
    dragOrigin.current = {
      taskId: task.id,
      mode,
      originX: e.clientX,
      origStart: task.start_date,
      origEnd: task.end_date,
    }
    applyPreview({ taskId: task.id, start: task.start_date, end: task.end_date })
    setDragging(true)
  }

  // Preview wins while a bar is being dragged.
  const effectiveDates = (task: TimelineTask) =>
    preview && preview.taskId === task.id
      ? { start: preview.start, end: preview.end }
      : { start: task.start_date, end: task.end_date }

  // Before anyone is staffed, fall back to the full roster so the assignee
  // picker is never empty for no obvious reason.
  const activeUsers = allUsers.filter((u) => u.active)
  const assignable = members.length > 0 ? members : activeUsers

  const toPayload = (v: TaskFormValues): TaskPayload => ({
    title: v.title,
    description: v.description,
    phase: v.phase,
    start_date: v.start_date,
    end_date: v.end_date || v.start_date,
    status: v.status,
    assignee_ids: v.assignee_ids,
  })

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    setError("")
    setSaving(true)
    try {
      await api.createTimelineTask(engagementId, toPayload(newValues))
      setNewValues(emptyForm())
      setShowNew(false)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create task")
    } finally {
      setSaving(false)
    }
  }

  const startEdit = (task: TimelineTask) => {
    setEditId(task.id)
    setEditValues({
      title: task.title,
      description: task.description,
      phase: task.phase,
      start_date: task.start_date,
      end_date: task.end_date,
      status: task.status,
      assignee_ids: task.assignees.map((a) => a.id),
    })
    setShowNew(false)
  }

  const handleUpdate = async (e: FormEvent) => {
    e.preventDefault()
    if (editId === null) return
    setError("")
    setSaving(true)
    try {
      await api.updateTimelineTask(engagementId, editId, toPayload(editValues))
      setEditId(null)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save task")
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (task: TimelineTask) => {
    if (!confirm(`Delete "${task.title}"?`)) return
    setError("")
    try {
      await api.deleteTimelineTask(engagementId, task.id)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete task")
    }
  }

  const advanceStatus = async (task: TimelineTask) => {
    const order = TASK_STATUSES.map((s) => s.value)
    const next = order[(order.indexOf(task.status as typeof order[number]) + 1) % order.length]
    setError("")
    try {
      await api.updateTimelineTask(engagementId, task.id, {
        title: task.title,
        description: task.description,
        phase: task.phase,
        start_date: task.start_date,
        end_date: task.end_date,
        status: next,
        assignee_ids: task.assignees.map((a) => a.id),
      })
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status")
    }
  }

  // Reorders within the task's own phase so the grouped view stays coherent.
  const move = async (task: TimelineTask, direction: -1 | 1) => {
    const phase = task.phase || UNPHASED
    const samePhase = tasks.filter((t) => (t.phase || UNPHASED) === phase)
    const localIndex = samePhase.findIndex((t) => t.id === task.id)
    const swapWith = samePhase[localIndex + direction]
    if (!swapWith) return

    const reordered = [...tasks]
    const a = reordered.findIndex((t) => t.id === task.id)
    const b = reordered.findIndex((t) => t.id === swapWith.id)
    ;[reordered[a], reordered[b]] = [reordered[b], reordered[a]]

    setTasks(reordered)
    try {
      await api.reorderTimelineTasks(engagementId, reordered.map((t) => t.id))
    } catch {
      load()
    }
  }

  const saveWindow = async (start: string, end: string) => {
    if (!engagement) return
    setError("")
    try {
      const updated = await api.updateEngagement(engagementId, {
        name: engagement.name,
        description: engagement.description,
        start_date: start,
        end_date: end || start,
      })
      onEngagementChange?.(updated)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save dates")
    }
  }

  const handleImportFile = async (file: File) => {
    setError("")
    setWarnings([])
    let parsed: ScheduleDocument
    try {
      parsed = JSON.parse(await file.text())
    } catch {
      setError("That file is not valid JSON")
      return
    }
    if (!parsed || typeof parsed !== "object") {
      setError("That file is not a schedule document")
      return
    }
    if (!Array.isArray(parsed.tasks)) {
      setError("JSON is missing a tasks array")
      return
    }
    if (importMode === "replace" && tasks.length > 0) {
      if (!confirm(`Replace ${tasks.length} existing task${tasks.length === 1 ? "" : "s"} with this template?`)) {
        return
      }
    }
    setImporting(true)
    try {
      const result = await api.importScheduleJSON(engagementId, {
        mode: importMode,
        anchor_date: anchorDate || undefined,
        schedule: parsed,
      })
      if (result.engagement) onEngagementChange?.(result.engagement)
      setWarnings(result.warnings || [])
      setShowTemplate(false)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed")
    } finally {
      setImporting(false)
    }
  }

  const copySpec = async () => {
    setError("")
    try {
      const spec = await api.getScheduleSpec()
      try {
        await navigator.clipboard.writeText(spec)
        setWarnings(["AI spec copied. Paste it into another model with the SOW or test plan."])
      } catch {
        const blob = new Blob([spec], { type: "text/markdown" })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = "schedule-json.md"
        a.click()
        URL.revokeObjectURL(url)
        setWarnings(["Clipboard blocked — downloaded schedule-json.md instead. Give that file to another AI with the SOW or test plan."])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not copy spec")
    }
  }

  const toggleMember = async (user: User) => {
    const next = members.some((m) => m.id === user.id)
      ? members.filter((m) => m.id !== user.id).map((m) => m.id)
      : [...members.map((m) => m.id), user.id]
    setError("")
    try {
      setMembers(await api.setEngagementMembers(engagementId, next))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update staffing")
    }
  }

  const counts: Record<string, number> = {}
  for (const t of tasks) counts[t.status] = (counts[t.status] || 0) + 1
  const doneCount = counts["done"] || 0
  const percentDone = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0

  // Chart window is the test dates union every task, padded. Today is only
  // included when it sits near that window so a future engagement does not
  // open on two weeks of empty days.
  const now = today()
  const bounds: Date[] = []
  const consider = (d: Date | null) => { if (d) bounds.push(d) }
  consider(parseDate(engagement?.start_date || ""))
  consider(parseDate(engagement?.end_date || ""))
  for (const t of tasks) {
    const dates = effectiveDates(t)
    consider(parseDate(dates.start))
    consider(parseDate(dates.end))
  }
  let rangeStart = bounds.length ? bounds.reduce((a, b) => (a < b ? a : b)) : now
  let rangeEnd = bounds.length ? bounds.reduce((a, b) => (a > b ? a : b)) : now
  if (now >= addDays(rangeStart, -7) && now <= addDays(rangeEnd, 7)) {
    if (now < rangeStart) rangeStart = now
    if (now > rangeEnd) rangeEnd = now
  }
  rangeStart = addDays(rangeStart, -2)
  rangeEnd = addDays(rangeEnd, 2)
  if (dayDiff(rangeStart, rangeEnd) < 13) rangeEnd = addDays(rangeStart, 13)

  const totalDays = dayDiff(rangeStart, rangeEnd) + 1
  const chartWidth = totalDays * DAY_WIDTH
  const days = Array.from({ length: totalDays }, (_, i) => addDays(rangeStart, i))
  const todayOffset = dayDiff(rangeStart, now)
  const groups = groupByPhase(tasks)
  const showChart = tasks.length > 0 || Boolean(engagement?.start_date || engagement?.end_date)

  if (loading) {
    return <div className="text-center py-12 text-muted-foreground">Loading...</div>
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2 flex-wrap text-sm">
            <span className="text-muted-foreground">
              {tasks.length} task{tasks.length !== 1 ? "s" : ""}
            </span>
            {TASK_STATUSES.filter((s) => counts[s.value]).map((s) => (
              <span key={s.value} className={`px-2 py-0.5 rounded-full border text-xs ${s.chip}`}>
                {counts[s.value]} {s.label}
              </span>
            ))}
          </div>
          {tasks.length > 0 && (
            <>
              <div className="flex items-center gap-2 mt-2">
                <div className="w-40 h-1.5 bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-green-600 rounded-full" style={{ width: `${percentDone}%` }} />
                </div>
                <span className="text-xs text-muted-foreground">{percentDone}% complete</span>
              </div>
              <p className="text-xs text-muted-foreground/70 mt-1.5">
                Drag a bar to reschedule it, or drag either edge to change its duration. Scroll the chart sideways for the full window.
              </p>
            </>
          )}
          <div className="flex items-end gap-2 mt-3">
            <div className="w-44">
              <p className="text-xs text-muted-foreground mb-1">Test start</p>
              <DatePicker
                value={engagement?.start_date || ""}
                onChange={(iso) => {
                  const end = engagement?.end_date || iso
                  saveWindow(iso, end < iso ? iso : end)
                  setAnchorDate(iso)
                }}
                placeholder="Kickoff"
              />
            </div>
            <div className="w-44">
              <p className="text-xs text-muted-foreground mb-1">Test end</p>
              <DatePicker
                value={engagement?.end_date || ""}
                onChange={(iso) => saveWindow(engagement?.start_date || iso, iso)}
                min={engagement?.start_date || undefined}
                placeholder="Last day"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setShowStaffing((s) => !s)}
            className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg bg-card hover:bg-accent text-sm transition-colors cursor-pointer"
          >
            <Users className="w-4 h-4" />
            Staffing
            {members.length > 0 && (
              <span className="text-xs text-muted-foreground">({members.length})</span>
            )}
          </button>
          <button
            onClick={() => {
              setShowTemplate((s) => !s)
              setAnchorDate(engagement?.start_date || toISO(today()))
              setShowStaffing(false)
            }}
            className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg bg-card hover:bg-accent text-sm transition-colors cursor-pointer"
          >
            <FileJson className="w-4 h-4" />
            Template
          </button>
          <button
            onClick={() => exportStatusReport(tasks, engagement, counts)}
            disabled={!tasks.length}
            className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg bg-card hover:bg-accent text-sm transition-colors disabled:opacity-50 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            Export Status
          </button>
          <button
            onClick={() => { setShowNew(true); setEditId(null) }}
            className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Task
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 bg-destructive/10 border border-destructive/20 text-red-400 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="mb-4 bg-card border border-border text-muted-foreground px-4 py-3 rounded-lg text-sm">
          <div className="flex items-start justify-between gap-2">
            <ul className="list-disc pl-4 space-y-1">
              {warnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
            <button onClick={() => setWarnings([])} className="p-1 rounded hover:bg-accent cursor-pointer shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {showStaffing && (
        <div className="mb-4 bg-card border border-border rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold">Staffed on this engagement</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Limits who appears in the assignee picker. With nobody selected, the whole roster is assignable.
              </p>
            </div>
            <button
              onClick={() => setShowStaffing(false)}
              className="p-1 rounded hover:bg-accent cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {activeUsers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No active accounts yet. Add teammates on the Team page.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {activeUsers.map((u) => {
                const staffed = members.some((m) => m.id === u.id)
                return (
                  <button
                    key={u.id}
                    onClick={() => toggleMember(u)}
                    className={`flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border text-xs transition-colors cursor-pointer ${
                      staffed
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-input bg-secondary text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Avatar user={u} size="sm" />
                    {u.display_name || u.username}
                    {staffed && <Check className="w-3 h-3 text-primary" />}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {showTemplate && (
        <div className="mb-4 bg-card border border-border rounded-lg p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold">Schedule template</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Import JSON from another engagement or from an AI that followed the spec.
              </p>
            </div>
            <button
              onClick={() => setShowTemplate(false)}
              className="p-1 rounded hover:bg-accent cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground mb-1">Kickoff for offset templates</p>
              <DatePicker
                value={anchorDate}
                onChange={setAnchorDate}
                placeholder="Kickoff date"
                clearable
              />
              <p className="text-[11px] text-muted-foreground mt-1">
                Tasks with start_offset land relative to this day (0 = kickoff).
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-1">On import</p>
              <div className="flex gap-2">
                <button
                  onClick={() => setImportMode("replace")}
                  className={`px-3 py-2 rounded-lg text-sm border cursor-pointer ${
                    importMode === "replace"
                      ? "border-primary bg-primary/10"
                      : "border-input bg-secondary text-muted-foreground"
                  }`}
                >
                  Replace existing
                </button>
                <button
                  onClick={() => setImportMode("append")}
                  className={`px-3 py-2 rounded-lg text-sm border cursor-pointer ${
                    importMode === "append"
                      ? "border-primary bg-primary/10"
                      : "border-input bg-secondary text-muted-foreground"
                  }`}
                >
                  Append
                </button>
              </div>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ""
              if (file) handleImportFile(file)
            }}
          />

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
              className="flex items-center gap-2 px-3 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {importing ? "Importing…" : "Import JSON"}
            </button>
            <button
              onClick={() => api.exportScheduleJSON(
                engagementId,
                `schedule-${(engagement?.name || "engagement").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`
              )}
              className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg bg-secondary hover:bg-accent text-sm cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              Export JSON
            </button>
            <button
              onClick={copySpec}
              className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg bg-secondary hover:bg-accent text-sm cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              Copy AI spec
            </button>
            <button
              onClick={() => api.downloadScheduleExample()}
              className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg bg-secondary hover:bg-accent text-sm cursor-pointer"
            >
              <FileJson className="w-4 h-4" />
              Download example
            </button>
          </div>
        </div>
      )}

      {showNew && (
        <div className="mb-4">
          <TaskForm
            values={newValues}
            onChange={setNewValues}
            onSubmit={handleCreate}
            onCancel={() => { setShowNew(false); setError("") }}
            assignable={assignable}
            saving={saving}
            submitLabel="Add Task"
          />
        </div>
      )}

      {!showChart ? (
        <div className="text-center py-12 text-muted-foreground">
          <CalendarDays className="w-12 h-12 mx-auto opacity-40" />
          <p className="mt-3">No scheduled tasks yet.</p>
          <p className="text-xs mt-1">
            Set the test dates above, import a JSON template, or add tasks by hand.
          </p>
        </div>
      ) : (
        <div className={`border border-border rounded-lg overflow-hidden bg-card ${dragging ? "select-none" : ""}`}>
          <div className="overflow-x-auto">
            <div style={{ minWidth: `calc(22rem + ${chartWidth}px)` }}>
              {/* Date header */}
              <div className="flex sticky top-0 z-20 bg-card border-b border-border">
                <div className={`${LEFT_COL} sticky left-0 z-30 bg-card border-r border-border px-4 py-2`}>
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                    Task
                  </span>
                </div>
                <div className="relative flex" style={{ width: chartWidth }}>
                  {days.map((d, i) => {
                    const weekend = d.getDay() === 0 || d.getDay() === 6
                    const isToday = i === todayOffset
                    const firstOfMonth = i === 0 || d.getDate() === 1
                    return (
                      <div
                        key={i}
                        style={{ width: DAY_WIDTH }}
                        className={`shrink-0 text-center py-1.5 border-r border-border/40 ${
                          weekend ? "bg-secondary/40" : ""
                        }`}
                      >
                        {firstOfMonth && (
                          <div className="text-[9px] uppercase text-primary font-semibold leading-tight">
                            {d.toLocaleDateString("en-US", { month: "short" })}
                          </div>
                        )}
                        <div className={`text-[10px] leading-tight ${
                          isToday ? "text-primary font-bold" : "text-muted-foreground"
                        }`}>
                          {d.getDate()}
                        </div>
                        <div className="text-[9px] text-muted-foreground/60 leading-tight">
                          {d.toLocaleDateString("en-US", { weekday: "narrow" })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {groups.length === 0 ? (
                <div className="flex border-b border-border">
                  <div className={`${LEFT_COL} sticky left-0 z-10 bg-card border-r border-border px-4 py-8 text-sm text-muted-foreground`}>
                    No tasks on this window yet. Import a template or add one.
                  </div>
                  <div className="relative" style={{ width: chartWidth }}>
                    {todayOffset >= 0 && todayOffset < totalDays && (
                      <div
                        className="absolute top-0 bottom-0 w-[2px] bg-primary/70"
                        style={{ left: todayOffset * DAY_WIDTH + DAY_WIDTH / 2 }}
                      />
                    )}
                  </div>
                </div>
              ) : groups.map((group) => (
                <div key={group.phase}>
                  <div className="flex bg-secondary/60 border-b border-border">
                    <div className={`${LEFT_COL} sticky left-0 z-10 bg-secondary/60 border-r border-border px-4 py-1.5`}>
                      <span className="text-xs font-semibold uppercase tracking-wide text-foreground">
                        {group.phase}
                      </span>
                      <span className="text-xs text-muted-foreground ml-2">
                        {group.tasks.length}
                      </span>
                    </div>
                    <div className="relative" style={{ width: chartWidth }}>
                      {todayOffset >= 0 && todayOffset < totalDays && (
                        <div
                          className="absolute top-0 bottom-0 w-[2px] bg-primary/70"
                          style={{ left: todayOffset * DAY_WIDTH + DAY_WIDTH / 2 }}
                        />
                      )}
                    </div>
                  </div>

                  {group.tasks.map((task) => {
                    const meta = statusMeta(task.status)
                    const dates = effectiveDates(task)
                    const start = parseDate(dates.start)
                    const end = parseDate(dates.end)
                    const offset = start ? dayDiff(rangeStart, start) : 0
                    const span = start && end ? dayDiff(start, end) + 1 : 0
                    const editing = editId === task.id
                    const isDragging = preview?.taskId === task.id

                    return (
                      <div key={task.id}>
                        <div className="flex border-b border-border/60 group hover:bg-secondary/20">
                          <div className={`${LEFT_COL} sticky left-0 z-10 bg-card group-hover:bg-secondary/20 border-r border-border px-4 py-2.5`}>
                            <div className="flex items-start gap-2">
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium truncate" title={task.title}>
                                  {task.title}
                                </p>
                                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                                  <button
                                    onClick={() => advanceStatus(task)}
                                    title="Click to advance status"
                                    className={`px-2 py-0.5 rounded-full border text-[11px] cursor-pointer ${meta.chip}`}
                                  >
                                    {meta.label}
                                  </button>
                                  <AvatarStack users={task.assignees} />
                                  {dates.start && (
                                    <span className={`text-[11px] ${isDragging ? "text-primary font-medium" : "text-muted-foreground"}`}>
                                      {dates.start === dates.end
                                        ? shortDate(dates.start)
                                        : `${shortDate(dates.start)} – ${shortDate(dates.end)}`}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                <div className="flex flex-col">
                                  <button
                                    onClick={() => move(task, -1)}
                                    title="Move up"
                                    className="p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                                  >
                                    <ChevronUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    onClick={() => move(task, 1)}
                                    title="Move down"
                                    className="p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                                  >
                                    <ChevronDown className="w-3 h-3" />
                                  </button>
                                </div>
                                <button
                                  onClick={() => (editing ? setEditId(null) : startEdit(task))}
                                  title="Edit"
                                  className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDelete(task)}
                                  title="Delete"
                                  className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-red-400 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="relative" style={{ width: chartWidth }}>
                            {days.map((d, i) => (
                              <div
                                key={i}
                                style={{ left: i * DAY_WIDTH, width: DAY_WIDTH }}
                                className={`absolute top-0 bottom-0 border-r border-border/30 ${
                                  d.getDay() === 0 || d.getDay() === 6 ? "bg-secondary/30" : ""
                                }`}
                              />
                            ))}
                            {todayOffset >= 0 && todayOffset < totalDays && (
                              <div
                                className="absolute top-0 bottom-0 w-[2px] bg-primary/70 z-10"
                                style={{ left: todayOffset * DAY_WIDTH + DAY_WIDTH / 2 }}
                              />
                            )}
                            {span > 0 && (
                              <div
                                className={`absolute top-1/2 -translate-y-1/2 h-5 rounded-md z-20 flex items-center px-2
                                  shadow-sm ring-1 ring-black/20 ${isDragging ? "ring-2 ring-primary z-30" : ""}`}
                                style={{
                                  left: offset * DAY_WIDTH + 3,
                                  width: Math.max(span * DAY_WIDTH - 6, 12),
                                }}
                                title={`${task.title} — drag the middle to move, drag an edge to resize`}
                              >
                                <div className={`absolute inset-0 rounded-md ${meta.bar} ${
                                  task.status === "skipped" ? "opacity-40" : "opacity-90"
                                }`} />

                                <div
                                  onPointerDown={(e) => beginDrag(e, task, "move")}
                                  className="absolute inset-0 cursor-grab active:cursor-grabbing"
                                />
                                <div
                                  onPointerDown={(e) => beginDrag(e, task, "start")}
                                  title="Drag to change the start date"
                                  className="absolute left-0 top-0 bottom-0 w-2 z-10 rounded-l-md cursor-col-resize
                                    hover:bg-white/40 active:bg-white/50"
                                />
                                <div
                                  onPointerDown={(e) => beginDrag(e, task, "end")}
                                  title="Drag to change the end date"
                                  className="absolute right-0 top-0 bottom-0 w-2 z-10 rounded-r-md cursor-col-resize
                                    hover:bg-white/40 active:bg-white/50"
                                />

                                {task.assignees.length > 0 && span * DAY_WIDTH > 60 && (
                                  <span className="relative text-[10px] font-semibold text-white truncate pointer-events-none">
                                    {task.assignees.map((a) => a.initials).join(" ")}
                                  </span>
                                )}

                                {isDragging && (
                                  <span className="absolute -top-6 left-0 whitespace-nowrap px-1.5 py-0.5 rounded
                                    bg-popover border border-border text-[10px] font-medium shadow-lg pointer-events-none">
                                    {dates.start === dates.end
                                      ? shortDate(dates.start)
                                      : `${shortDate(dates.start)} – ${shortDate(dates.end)}`}
                                    <span className="text-muted-foreground ml-1">({span}d)</span>
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {editing && (
                          <div className="border-b border-border bg-background/40 p-4">
                            <TaskForm
                              values={editValues}
                              onChange={setEditValues}
                              onSubmit={handleUpdate}
                              onCancel={() => { setEditId(null); setError("") }}
                              assignable={assignable}
                              saving={saving}
                              submitLabel="Save Changes"
                            />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
