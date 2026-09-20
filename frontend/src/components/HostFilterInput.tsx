import { useEffect, useRef, useState } from "react"
import { Crosshair, X } from "lucide-react"
import { api } from "@/lib/api"
import type { NmapHostSuggestion } from "@/types"

interface HostFilterInputProps {
  engagementId: number
  value: string
  onChange: (value: string) => void
}

/**
 * Replaces the per-host dropdown, which became unusable once an engagement
 * held six figures of addresses. Accepts a CIDR block, an octet prefix, or a
 * substring of an IP or hostname, and offers matching hosts as you type.
 */
export default function HostFilterInput({ engagementId, value, onChange }: HostFilterInputProps) {
  const [draft, setDraft] = useState(value)
  const [suggestions, setSuggestions] = useState<NmapHostSuggestion[]>([])
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setDraft(value) }, [value])

  useEffect(() => {
    if (!open) return
    const timer = setTimeout(async () => {
      try {
        setSuggestions(await api.searchNmapHosts(engagementId, draft))
      } catch {
        setSuggestions([])
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [draft, engagementId, open])

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", onClickOutside)
    return () => document.removeEventListener("mousedown", onClickOutside)
  }, [])

  const commit = (next: string) => {
    setDraft(next)
    onChange(next)
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Crosshair className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
        <input
          value={draft}
          onChange={(e) => { setDraft(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit(draft)
            if (e.key === "Escape") setOpen(false)
          }}
          placeholder="Host, 10.4., or 10.0.0.0/20"
          title="Filter by CIDR block, octet prefix, IP, or hostname"
          className="w-56 pl-8 pr-7 py-1 bg-card border border-input rounded-md text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {value && (
          <button
            onClick={() => commit("")}
            title="Clear host filter"
            className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
          >
            <X className="w-3 h-3 text-muted-foreground hover:text-foreground" />
          </button>
        )}
      </div>

      {open && suggestions.length > 0 && (
        <div className="absolute left-0 mt-1 w-72 max-h-72 overflow-auto bg-card border border-border rounded-lg shadow-lg z-30 py-1">
          {suggestions.map((s) => (
            <button
              key={s.ip}
              onClick={() => commit(s.ip)}
              className="w-full flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-accent cursor-pointer text-left"
            >
              <span className="min-w-0">
                <span className="font-mono text-xs">{s.ip}</span>
                {s.hostname && (
                  <span className="block text-[11px] text-muted-foreground truncate">{s.hostname}</span>
                )}
              </span>
              <span className="text-[11px] text-muted-foreground shrink-0">
                {s.open_ports} open
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
