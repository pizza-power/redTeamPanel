import { useState, useEffect, useCallback, useRef, type DragEvent } from "react"
import { Plus, Trash2, Pencil, Check, X, Upload, Download, FileText, File } from "lucide-react"
import type { EngagementNote, NoteAttachment } from "@/types"
import { api } from "@/lib/api"
import ImagePreviewModal from "./ImagePreviewModal"

interface EngagementNotesProps {
  engagementId: number
}

function isImage(mimeType: string): boolean {
  return mimeType.startsWith("image/")
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function FileIcon({ mimeType }: { mimeType: string }) {
  if (mimeType.includes("pdf")) return <FileText className="w-6 h-6 text-red-400" />
  if (mimeType.includes("text")) return <FileText className="w-6 h-6 text-blue-400" />
  return <File className="w-6 h-6 text-muted-foreground" />
}

function NoteAttachmentUploader({ engagementId, noteId, onUpload }: {
  engagementId: number
  noteId: number
  onUpload: (attachments: NoteAttachment[]) => void
}) {
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFiles = async (files: FileList | File[]) => {
    if (!files.length) return
    setUploading(true)
    try {
      const result = await api.uploadNoteAttachment(engagementId, noteId, files)
      onUpload(result)
    } catch (err) {
      console.error("Upload failed:", err)
    } finally {
      setUploading(false)
    }
  }

  const handleDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    handleFiles(e.dataTransfer.files)
  }

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      onClick={() => fileInputRef.current?.click()}
      className={`border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors ${
        dragging ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground"
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => e.target.files && handleFiles(e.target.files)}
      />
      <Upload className="w-5 h-5 mx-auto mb-1.5 text-muted-foreground" />
      {uploading ? (
        <p className="text-xs text-muted-foreground">Uploading...</p>
      ) : (
        <p className="text-xs text-muted-foreground">Drop files or click to attach</p>
      )}
    </div>
  )
}

function NoteAttachmentGallery({ attachments, onDelete }: {
  attachments: NoteAttachment[]
  onDelete: (id: number) => void
}) {
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)

  const imageItems = attachments
    .map((a, idx) => ({ a, idx }))
    .filter(({ a }) => isImage(a.mime_type))

  const openPreview = (attachmentIdx: number) => {
    const imgIdx = imageItems.findIndex(({ idx }) => idx === attachmentIdx)
    if (imgIdx !== -1) setPreviewIndex(imgIdx)
  }

  if (!attachments.length) return null

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
        {attachments.map((a, idx) => (
          <div key={a.id} className="bg-secondary border border-border rounded-lg overflow-hidden">
            {isImage(a.mime_type) ? (
              <button
                onClick={() => openPreview(idx)}
                className="block w-full cursor-pointer"
              >
                <img
                  src={api.noteAttachmentDownloadUrl(a.id)}
                  alt={a.original_name}
                  className="w-full h-36 object-cover bg-black"
                />
              </button>
            ) : (
              <a href={api.noteAttachmentDownloadUrl(a.id)} className="flex items-center justify-center h-36 bg-card">
                <FileIcon mimeType={a.mime_type} />
              </a>
            )}
            <div className="p-2">
              <p className="text-xs font-medium truncate" title={a.original_name}>{a.original_name}</p>
              <p className="text-xs text-muted-foreground">{formatSize(a.size_bytes)}</p>
              <div className="flex items-center gap-1 mt-1.5">
                <a
                  href={api.noteAttachmentDownloadUrl(a.id)}
                  className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground"
                  title="Download"
                >
                  <Download className="w-3 h-3" />
                </a>
                <button
                  onClick={() => { if (confirm("Delete this attachment?")) onDelete(a.id) }}
                  className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-red-400 cursor-pointer"
                  title="Delete"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {previewIndex !== null && imageItems[previewIndex] && (
        <ImagePreviewModal
          src={api.noteAttachmentDownloadUrl(imageItems[previewIndex].a.id)}
          alt={imageItems[previewIndex].a.original_name}
          downloadUrl={api.noteAttachmentDownloadUrl(imageItems[previewIndex].a.id)}
          onClose={() => setPreviewIndex(null)}
          hasPrev={previewIndex > 0}
          hasNext={previewIndex < imageItems.length - 1}
          onPrev={() => setPreviewIndex((i) => Math.max(0, (i ?? 0) - 1))}
          onNext={() => setPreviewIndex((i) => Math.min(imageItems.length - 1, (i ?? 0) + 1))}
        />
      )}
    </>
  )
}

export default function EngagementNotes({ engagementId }: EngagementNotesProps) {
  const [notes, setNotes] = useState<EngagementNote[]>([])
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [newTitle, setNewTitle] = useState("")
  const [newContent, setNewContent] = useState("")
  const [newShowInTimeline, setNewShowInTimeline] = useState(true)
  const [editId, setEditId] = useState<number | null>(null)
  const [editTitle, setEditTitle] = useState("")
  const [editContent, setEditContent] = useState("")
  const [editShowInTimeline, setEditShowInTimeline] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.getEngagementNotes(engagementId)
      setNotes(data)
    } finally {
      setLoading(false)
    }
  }, [engagementId])

  useEffect(() => { load() }, [load])

  const handleCreate = async () => {
    if (!newTitle.trim() && !newContent.trim()) return
    setSaving(true)
    try {
      await api.createEngagementNote(engagementId, newTitle.trim(), newContent.trim(), newShowInTimeline)
      setNewTitle("")
      setNewContent("")
      setNewShowInTimeline(true)
      setShowNew(false)
      load()
    } finally {
      setSaving(false)
    }
  }

  const handleUpdate = async (noteId: number) => {
    if (!editTitle.trim() && !editContent.trim()) return
    setSaving(true)
    try {
      await api.updateEngagementNote(engagementId, noteId, editTitle.trim(), editContent.trim(), editShowInTimeline)
      setEditId(null)
      setEditTitle("")
      setEditContent("")
      setEditShowInTimeline(true)
      load()
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (noteId: number) => {
    if (!confirm("Delete this note and all its attachments?")) return
    await api.deleteEngagementNote(engagementId, noteId)
    load()
  }

  const startEdit = (note: EngagementNote) => {
    setEditId(note.id)
    setEditTitle(note.title)
    setEditContent(note.content)
    setEditShowInTimeline(note.show_in_timeline)
    setShowNew(false)
  }

  const handleAttachmentUpload = (noteId: number, newAttachments: NoteAttachment[]) => {
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId
          ? { ...n, attachments: [...(n.attachments || []), ...newAttachments] }
          : n
      )
    )
  }

  const handleAttachmentDelete = async (attachmentId: number) => {
    await api.deleteNoteAttachment(attachmentId)
    setNotes((prev) =>
      prev.map((n) => ({
        ...n,
        attachments: (n.attachments || []).filter((a) => a.id !== attachmentId),
      }))
    )
  }

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr)
    return d.toLocaleDateString() + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-muted-foreground">{notes.length} note{notes.length !== 1 ? "s" : ""}</p>
        <button
          onClick={() => { setShowNew(true); setEditId(null) }}
          className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Note
        </button>
      </div>

      {showNew && (
        <div className="mb-4 bg-card border border-border rounded-lg p-4 space-y-3">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Note title (shown on timeline)"
            className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring text-sm"
            autoFocus
          />
          <textarea
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            rows={5}
            placeholder="Details (optional)..."
            className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-y text-sm"
          />
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={newShowInTimeline}
              onChange={(e) => setNewShowInTimeline(e.target.checked)}
              className="w-4 h-4 rounded border-input bg-secondary accent-primary"
            />
            <span className="text-xs text-muted-foreground">Include in timeline</span>
          </label>
          <div className="flex gap-2">
            <button
              onClick={handleCreate}
              disabled={saving || (!newTitle.trim() && !newContent.trim())}
              className="px-4 py-1.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Saving..." : "Save Note"}
            </button>
            <button
              onClick={() => { setShowNew(false); setNewTitle(""); setNewContent(""); setNewShowInTimeline(true) }}
              className="px-4 py-1.5 border border-input rounded-lg text-sm hover:bg-accent cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Loading...</div>
      ) : notes.length === 0 && !showNew ? (
        <div className="text-center py-12 text-muted-foreground">
          <StickyNoteIcon />
          <p className="mt-3">No notes yet. Add one to document your engagement.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {notes.map((note) => (
            <div key={note.id} className="bg-card border border-border rounded-lg p-4">
              {editId === note.id ? (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="Note title"
                    className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-ring text-sm"
                    autoFocus
                  />
                  <textarea
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    rows={5}
                    className="w-full px-3 py-2 bg-secondary border border-input rounded-lg text-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-y text-sm"
                  />
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editShowInTimeline}
                        onChange={(e) => setEditShowInTimeline(e.target.checked)}
                        className="w-4 h-4 rounded border-input bg-secondary accent-primary"
                      />
                      <span className="text-xs text-muted-foreground">Include in timeline</span>
                    </label>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleUpdate(note.id)}
                        disabled={saving || (!editTitle.trim() && !editContent.trim())}
                        className="p-1.5 rounded hover:bg-accent text-green-400 cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => { setEditId(null); setEditTitle(""); setEditContent("") }}
                        className="p-1.5 rounded hover:bg-accent text-muted-foreground cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {note.title && (
                    <h3 className="font-semibold text-foreground mb-1">{note.title}</h3>
                  )}
                  {note.content && (
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                      {note.content}
                    </div>
                  )}

                  <NoteAttachmentGallery
                    attachments={note.attachments || []}
                    onDelete={handleAttachmentDelete}
                  />

                  <div className="mt-3">
                    <NoteAttachmentUploader
                      engagementId={engagementId}
                      noteId={note.id}
                      onUpload={(atts) => handleAttachmentUpload(note.id, atts)}
                    />
                  </div>

                  <div className="flex items-center justify-between mt-3 pt-3 border-t border-border/50">
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-muted-foreground">
                        {formatDate(note.created_at)}
                        {note.updated_at !== note.created_at && " (edited)"}
                      </span>
                      {!note.show_in_timeline && (
                        <span className="text-xs text-muted-foreground/50 italic">hidden from timeline</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => startEdit(note)}
                        className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(note.id)}
                        className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function StickyNoteIcon() {
  return (
    <svg className="w-12 h-12 mx-auto opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 3.75V16.5L12 20.25H4.5a.75.75 0 0 1-.75-.75V4.5a.75.75 0 0 1 .75-.75h11.25a.75.75 0 0 1 .75.75Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 20.25v-3.75a.75.75 0 0 1 .75-.75h3.75" />
    </svg>
  )
}
