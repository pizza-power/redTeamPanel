import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react"
import { Check, Download, Eye, File, FileImage, FileText, Loader2, Pencil, Search, Trash2, Upload, X } from "lucide-react"
import FilePreviewModal from "@/components/FilePreviewModal"
import { api } from "@/lib/api"
import { previewKind } from "@/lib/filePreview"
import type { EngagementFile } from "@/types"

interface EngagementFilesProps {
  engagementId: number
}

// Offered in the category box alongside whatever the engagement already uses.
const SUGGESTED_CATEGORIES = [
  "Nessus", "Burp", "BloodHound", "Nuclei", "Masscan", "Gobuster", "Responder",
  "Credentials", "Loot", "Wordlist", "Screenshots", "Other",
]

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export default function EngagementFiles({ engagementId }: EngagementFilesProps) {
  const [files, setFiles] = useState<EngagementFile[]>([])
  const [loading, setLoading] = useState(true)

  const [category, setCategory] = useState("")
  const [description, setDescription] = useState("")
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [search, setSearch] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("")

  const [editingId, setEditingId] = useState<number | null>(null)
  const [editCategory, setEditCategory] = useState("")
  const [editDescription, setEditDescription] = useState("")

  const [previewing, setPreviewing] = useState<EngagementFile | null>(null)
  const closePreview = useCallback(() => setPreviewing(null), [])

  const load = useCallback(async () => {
    try {
      setFiles(await api.getEngagementFiles(engagementId))
    } finally {
      setLoading(false)
    }
  }, [engagementId])

  useEffect(() => {
    load()
  }, [load])

  const categories = useMemo(
    () => [...new Set(files.map((f) => f.category).filter(Boolean))].sort(),
    [files]
  )
  const categoryOptions = useMemo(
    () => [...new Set([...categories, ...SUGGESTED_CATEGORIES])],
    [categories]
  )

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return files.filter((f) => {
      if (categoryFilter && f.category !== categoryFilter) return false
      if (!q) return true
      return [f.original_name, f.category, f.description, f.uploaded_by]
        .some((v) => v.toLowerCase().includes(q))
    })
  }, [files, search, categoryFilter])

  const handleFiles = async (list: FileList | File[]) => {
    if (!list.length) return
    setUploading(true)
    setUploadError(null)
    try {
      const resp = await api.uploadEngagementFiles(engagementId, list, { category, description })
      if (resp.errors?.length) {
        setUploadError(resp.errors.map((e) => `${e.file}: ${e.error}`).join("; "))
      }
      setDescription("")
      await load()
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  const handleDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    handleFiles(e.dataTransfer.files)
  }

  const startEdit = (f: EngagementFile) => {
    setEditingId(f.id)
    setEditCategory(f.category)
    setEditDescription(f.description)
  }

  const saveEdit = async (f: EngagementFile) => {
    const updated = await api.updateEngagementFile(engagementId, f.id, {
      category: editCategory,
      description: editDescription,
    })
    setFiles(files.map((x) => (x.id === f.id ? updated : x)))
    setEditingId(null)
  }

  const handleDelete = async (f: EngagementFile) => {
    if (!confirm(`Delete ${f.original_name}?`)) return
    await api.deleteEngagementFile(engagementId, f.id)
    setFiles(files.filter((x) => x.id !== f.id))
  }

  const inputClass =
    "px-3 py-1.5 rounded-md border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring"

  return (
    <div className="space-y-4">
      <datalist id="engagement-file-categories">
        {categoryOptions.map((c) => <option key={c} value={c} />)}
      </datalist>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          list="engagement-file-categories"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Category (e.g. Nessus)"
          className={`${inputClass} sm:w-56`}
        />
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description (optional) — applied to the next upload"
          className={`${inputClass} flex-1`}
        />
      </div>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-lg p-5 text-center cursor-pointer transition-colors ${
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
        {uploading ? (
          <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            Uploading...
          </p>
        ) : (
          <>
            <Upload className="w-5 h-5 mx-auto mb-2 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Drop any files here or click to browse
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Scan exports, tool output, loot — stored as-is, not parsed. Up to 1 GB per file.
            </p>
          </>
        )}
      </div>

      {uploadError && (
        <div className="flex items-start gap-2 p-3 rounded-lg border border-destructive/40 bg-destructive/10 text-sm">
          <span className="flex-1 text-destructive">{uploadError}</span>
          <button onClick={() => setUploadError(null)} className="cursor-pointer">
            <X className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>
      )}

      {files.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <div className="relative sm:w-72">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search files..."
              className={`${inputClass} w-full pl-8`}
            />
          </div>
          {categories.length > 0 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className={inputClass}
            >
              <option value="">All categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
          <span className="text-xs text-muted-foreground sm:ml-auto">
            {visible.length === files.length
              ? `${files.length} file${files.length === 1 ? "" : "s"}`
              : `${visible.length} of ${files.length} files`}
          </span>
        </div>
      )}

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading files...
        </p>
      ) : files.length === 0 ? (
        <p className="text-sm text-muted-foreground">No files uploaded yet.</p>
      ) : (
        <div className="border border-border rounded-lg divide-y divide-border">
          {visible.map((f) => {
            const kind = previewKind(f.original_name)
            const Icon = kind === "image" ? FileImage : kind === "text" ? FileText : File
            const downloadUrl = api.engagementFileDownloadUrl(engagementId, f.id)

            return editingId === f.id ? (
              <div key={f.id} className="flex flex-col sm:flex-row gap-2 px-4 py-2.5">
                <input
                  list="engagement-file-categories"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  placeholder="Category"
                  className={`${inputClass} sm:w-48`}
                />
                <input
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && saveEdit(f)}
                  placeholder="Description"
                  className={`${inputClass} flex-1`}
                  autoFocus
                />
                <div className="flex gap-1">
                  <button
                    onClick={() => saveEdit(f)}
                    className="p-1.5 rounded-md border border-input hover:bg-accent cursor-pointer"
                    title="Save"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setEditingId(null)}
                    className="p-1.5 rounded-md border border-input hover:bg-accent cursor-pointer"
                    title="Cancel"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div key={f.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {kind ? (
                      <button
                        onClick={() => setPreviewing(f)}
                        className="font-medium truncate hover:underline cursor-pointer text-left"
                        title={`Preview ${f.original_name}`}
                      >
                        {f.original_name}
                      </button>
                    ) : (
                      <a
                        href={downloadUrl}
                        className="font-medium truncate hover:underline"
                        title={`Download ${f.original_name} (not previewable)`}
                      >
                        {f.original_name}
                      </a>
                    )}
                    {f.category && (
                      <button
                        onClick={() => setCategoryFilter(categoryFilter === f.category ? "" : f.category)}
                        className="text-[10px] uppercase tracking-wide font-semibold px-1.5 py-0.5 rounded bg-primary/10 text-primary cursor-pointer whitespace-nowrap"
                        title="Filter by this category"
                      >
                        {f.category}
                      </button>
                    )}
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {formatBytes(f.size_bytes)}
                    </span>
                  </div>
                  {f.description && (
                    <p className="text-xs text-muted-foreground truncate">{f.description}</p>
                  )}
                </div>
                <span className="text-xs text-muted-foreground hidden lg:block whitespace-nowrap">
                  {f.uploaded_by && `${f.uploaded_by} · `}
                  {new Date(f.uploaded_at).toLocaleString()}
                </span>
                {kind && (
                  <button
                    onClick={() => setPreviewing(f)}
                    className="p-1.5 rounded-md border border-input hover:bg-accent cursor-pointer"
                    title="Preview"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                )}
                <a
                  href={downloadUrl}
                  className="p-1.5 rounded-md border border-input hover:bg-accent"
                  title="Download"
                >
                  <Download className="w-3.5 h-3.5" />
                </a>
                <button
                  onClick={() => startEdit(f)}
                  className="p-1.5 rounded-md border border-input hover:bg-accent cursor-pointer"
                  title="Edit category and description"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(f)}
                  className="p-1.5 rounded-md border border-input hover:bg-accent text-destructive cursor-pointer"
                  title="Delete file"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )
          })}
          {visible.length === 0 && (
            <p className="px-4 py-3 text-sm text-muted-foreground">No files match the current filter.</p>
          )}
        </div>
      )}

      {previewing && (
        <FilePreviewModal
          name={previewing.original_name}
          kind={previewKind(previewing.original_name) ?? "text"}
          downloadUrl={api.engagementFileDownloadUrl(engagementId, previewing.id)}
          onClose={closePreview}
        />
      )}
    </div>
  )
}
