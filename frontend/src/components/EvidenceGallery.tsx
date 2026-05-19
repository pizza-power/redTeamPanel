import { useState } from "react"
import { Download, Trash2, FileText, File } from "lucide-react"
import type { Evidence } from "@/types"
import { api } from "@/lib/api"
import ImagePreviewModal from "./ImagePreviewModal"

interface EvidenceGalleryProps {
  evidence: Evidence[]
  onDelete: (id: number) => void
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
  if (mimeType.includes("pdf")) return <FileText className="w-8 h-8 text-red-400" />
  if (mimeType.includes("text")) return <FileText className="w-8 h-8 text-blue-400" />
  return <File className="w-8 h-8 text-muted-foreground" />
}

export default function EvidenceGallery({ evidence, onDelete }: EvidenceGalleryProps) {
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)

  const imageItems = evidence
    .map((ev, idx) => ({ ev, idx }))
    .filter(({ ev }) => isImage(ev.mime_type))

  const openPreview = (evidenceIdx: number) => {
    const imgIdx = imageItems.findIndex(({ idx }) => idx === evidenceIdx)
    if (imgIdx !== -1) setPreviewIndex(imgIdx)
  }

  if (!evidence.length) {
    return <p className="text-sm text-muted-foreground">No evidence attached.</p>
  }

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {evidence.map((ev, idx) => (
          <div key={ev.id} className="bg-card border border-border rounded-lg overflow-hidden">
            {isImage(ev.mime_type) ? (
              <button
                onClick={() => openPreview(idx)}
                className="block w-full cursor-pointer"
              >
                <img
                  src={api.evidenceDownloadUrl(ev.id)}
                  alt={ev.original_name}
                  className="w-full h-48 object-cover bg-black"
                />
              </button>
            ) : (
              <a
                href={api.evidenceDownloadUrl(ev.id)}
                className="flex items-center justify-center h-48 bg-secondary"
              >
                <FileIcon mimeType={ev.mime_type} />
              </a>
            )}
            <div className="p-3">
              <p className="text-sm font-medium truncate" title={ev.original_name}>
                {ev.original_name}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{formatSize(ev.size_bytes)}</p>
              <div className="flex items-center gap-1 mt-2">
                <a
                  href={api.evidenceDownloadUrl(ev.id)}
                  className="p-1.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground"
                  title="Download"
                >
                  <Download className="w-3.5 h-3.5" />
                </a>
                <button
                  onClick={() => {
                    if (confirm("Delete this evidence?")) onDelete(ev.id)
                  }}
                  className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-red-400 cursor-pointer"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {previewIndex !== null && imageItems[previewIndex] && (
        <ImagePreviewModal
          src={api.evidenceDownloadUrl(imageItems[previewIndex].ev.id)}
          alt={imageItems[previewIndex].ev.original_name}
          downloadUrl={api.evidenceDownloadUrl(imageItems[previewIndex].ev.id)}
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
