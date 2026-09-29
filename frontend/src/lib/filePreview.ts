// Decides which uploaded files may be shown inline. Keyed on the extension of
// the original name, never the uploader-supplied MIME type, and allowlisted:
// anything not listed here (HTML, SVG, PDF, executables, archives, office
// docs) is only ever downloaded.

export type PreviewKind = "image" | "text"

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp"])

// Rendered as plain text through React, so contents are never interpreted —
// scripts and configs are as safe to show as logs.
const TEXT_EXTENSIONS = new Set([
  "txt", "log", "out", "md", "csv", "tsv", "json", "jsonl", "ndjson", "xml",
  "nessus", "nmap", "gnmap", "yaml", "yml", "toml", "ini", "conf", "cfg",
  "sql", "sh", "ps1", "py", "rb", "go", "js", "ts", "pl", "php", "bat",
  "hash", "hashes", "pot", "lst", "list", "diff", "patch", "har", "req",
])

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".")
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase()
}

export function previewKind(name: string): PreviewKind | null {
  const ext = extensionOf(name)
  if (IMAGE_EXTENSIONS.has(ext)) return "image"
  if (TEXT_EXTENSIONS.has(ext)) return "text"
  return null
}

// A NUL byte in the first chunk means the extension lied about the contents.
export function looksBinary(text: string): boolean {
  return text.slice(0, 8192).includes("\u0000")
}

// Minimal RFC 4180 parser: quoted fields, escaped quotes, embedded newlines.
export function parseDelimited(text: string, delimiter: string, maxRows: number): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let quoted = false

  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        field += ch
      }
    } else if (ch === '"' && field === "") {
      quoted = true
    } else if (ch === delimiter) {
      row.push(field)
      field = ""
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else {
      field += ch
    }
  }
  if ((field !== "" || row.length) && rows.length < maxRows) {
    row.push(field)
    rows.push(row)
  }
  return rows
}
