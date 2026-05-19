import { useState, useRef, type DragEvent } from "react"
import { Upload } from "lucide-react"
import { api } from "@/lib/api"
import type { Evidence } from "@/types"

interface EvidenceUploaderProps {
  findingId: number
  onUpload: (evidence: Evidence[]) => void
}

export default function EvidenceUploader({ findingId, onUpload }: EvidenceUploaderProps) {
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFiles = async (files: FileList | File[]) => {
    if (!files.length) return
    setUploading(true)
    try {
      const result = await api.uploadEvidence(findingId, files)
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
      className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${
        dragging
          ? "border-primary bg-primary/5"
          : "border-border hover:border-muted-foreground"
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => e.target.files && handleFiles(e.target.files)}
      />
      <Upload className="w-6 h-6 mx-auto mb-2 text-muted-foreground" />
      {uploading ? (
        <p className="text-sm text-muted-foreground">Uploading...</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Drag & drop files here or click to browse
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Images, PDFs, text files, or any evidence (max 50 MB per file)
          </p>
        </>
      )}
    </div>
  )
}
