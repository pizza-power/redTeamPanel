import { useEffect, useMemo, useState } from "react"
import { Download, Loader2, X } from "lucide-react"
import { api } from "@/lib/api"
import { extensionOf, looksBinary, parseDelimited, type PreviewKind } from "@/lib/filePreview"

interface FilePreviewModalProps {
  name: string
  kind: PreviewKind
  downloadUrl: string
  onClose: () => void
}

const MAX_PREVIEW_BYTES = 2 << 20 // 2 MB
const MAX_TABLE_ROWS = 1000

type TextState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; text: string; truncated: boolean }

export default function FilePreviewModal({ name, kind, downloadUrl, onClose }: FilePreviewModalProps) {
  const [state, setState] = useState<TextState>({ status: "loading" })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    document.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
    }
  }, [onClose])

  useEffect(() => {
    if (kind !== "text") return
    let cancelled = false
    api.fetchTextPreview(downloadUrl, MAX_PREVIEW_BYTES)
      .then(({ text, truncated }) => {
        if (cancelled) return
        if (looksBinary(text)) {
          setState({ status: "error", message: "This file contains binary data and can't be previewed. Download it instead." })
        } else {
          setState({ status: "ready", text, truncated })
        }
      })
      .catch((err) => {
        if (!cancelled) setState({ status: "error", message: err instanceof Error ? err.message : "Failed to load file" })
      })
    return () => { cancelled = true }
  }, [kind, downloadUrl])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex flex-col bg-card border border-border rounded-lg overflow-hidden max-h-[90vh] ${
          kind === "image" ? "max-w-[90vw]" : "w-full max-w-6xl"
        }`}
      >
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border">
          <span className="flex-1 min-w-0 text-sm font-medium truncate" title={name}>{name}</span>
          {state.status === "ready" && state.truncated && (
            <span className="text-xs text-yellow-400 whitespace-nowrap">
              Showing first {MAX_PREVIEW_BYTES >> 20} MB
            </span>
          )}
          <a
            href={downloadUrl}
            className="p-1.5 rounded-md border border-input hover:bg-accent"
            title="Download"
          >
            <Download className="w-3.5 h-3.5" />
          </a>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md border border-input hover:bg-accent cursor-pointer"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-auto min-h-0">
          {kind === "image" ? (
            <img src={downloadUrl} alt={name} className="max-w-[90vw] max-h-[80vh] object-contain mx-auto" />
          ) : state.status === "loading" ? (
            <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading...
            </p>
          ) : state.status === "error" ? (
            <p className="p-4 text-sm text-destructive">{state.message}</p>
          ) : (
            <TextBody name={name} text={state.text} truncated={state.truncated} />
          )}
        </div>
      </div>
    </div>
  )
}

function TextBody({ name, text, truncated }: { name: string; text: string; truncated: boolean }) {
  const ext = extensionOf(name)

  const table = useMemo(() => {
    if (ext !== "csv" && ext !== "tsv") return null
    // Header plus one row past the limit, to know whether rows were cut.
    return parseDelimited(text, ext === "tsv" ? "\t" : ",", MAX_TABLE_ROWS + 2)
  }, [ext, text])

  // A truncated JSON document won't parse, so it falls through to raw text.
  const pretty = useMemo(() => {
    if (ext !== "json" || truncated) return null
    try {
      return JSON.stringify(JSON.parse(text), null, 2)
    } catch {
      return null
    }
  }, [ext, text, truncated])

  if (!text) {
    return <p className="p-4 text-sm text-muted-foreground">This file is empty.</p>
  }

  if (table && table.length > 1) {
    const [header, ...body] = table
    const shown = body.slice(0, MAX_TABLE_ROWS)
    return (
      <>
        <table className="text-xs border-collapse">
          <thead className="sticky top-0 bg-muted">
            <tr>
              {header.map((h, i) => (
                <th key={i} className="px-3 py-1.5 text-left font-semibold border-b border-border whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, r) => (
              <tr key={r} className="border-b border-border/50 hover:bg-accent/30">
                {row.map((cell, c) => (
                  <td key={c} className="px-3 py-1 align-top whitespace-pre-wrap max-w-md">{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {body.length > shown.length && (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            Showing the first {shown.length.toLocaleString()} rows. Download the file for the rest.
          </p>
        )}
      </>
    )
  }

  return (
    <pre className="p-4 text-xs font-mono whitespace-pre-wrap break-all">{pretty ?? text}</pre>
  )
}
