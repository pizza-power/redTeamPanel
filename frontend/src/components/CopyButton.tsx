import { useEffect, useState } from "react"
import { Check, Copy } from "lucide-react"

// navigator.clipboard only exists in secure contexts; internal deployments are
// often plain http on an IP, so fall back to the legacy execCommand path.
async function writeClipboard(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text)
    return
  }
  const el = document.createElement("textarea")
  el.value = text
  el.style.position = "fixed"
  el.style.opacity = "0"
  document.body.appendChild(el)
  el.select()
  try {
    document.execCommand("copy")
  } finally {
    document.body.removeChild(el)
  }
}

interface CopyButtonProps {
  value: string
  label?: string
  className?: string
}

// Small inline copy icon. Stops propagation so it can sit inside clickable rows.
export default function CopyButton({ value, label = "Copy", className = "" }: CopyButtonProps) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1200)
    return () => clearTimeout(t)
  }, [copied])

  return (
    <button
      type="button"
      onClick={async (e) => {
        e.stopPropagation()
        try {
          await writeClipboard(value)
          setCopied(true)
        } catch {
          // clipboard blocked; nothing useful to show
        }
      }}
      title={copied ? "Copied" : `${label}: ${value}`}
      aria-label={label}
      className={`shrink-0 p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-accent opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity ${copied ? "opacity-100 text-green-400" : ""} ${className}`}
    >
      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
    </button>
  )
}
