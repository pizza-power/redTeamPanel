import { Fragment, useEffect, useState } from "react"
import { ChevronDown, ChevronRight, ChevronUp, Loader2 } from "lucide-react"
import { api } from "@/lib/api"
import CopyButton from "@/components/CopyButton"
import type { NmapPortRow } from "@/types"

export type PortSortKey =
  | "ip" | "hostname" | "port" | "protocol" | "state"
  | "service" | "product" | "version" | "os_name" | "scan"

const COLUMNS: { key: PortSortKey; label: string; className?: string }[] = [
  { key: "ip", label: "Host" },
  { key: "port", label: "Port", className: "w-20" },
  { key: "protocol", label: "Proto", className: "w-20" },
  { key: "state", label: "State", className: "w-24" },
  { key: "service", label: "Service" },
  { key: "product", label: "Product" },
  { key: "version", label: "Version" },
  { key: "os_name", label: "OS" },
  { key: "scan", label: "Scan" },
]

export function stateClass(state: string) {
  switch (state) {
    case "open":
      return "bg-green-500/15 text-green-400"
    case "filtered":
      return "bg-yellow-500/15 text-yellow-400"
    case "closed":
      return "bg-muted text-muted-foreground"
    default:
      return "bg-blue-500/15 text-blue-400"
  }
}

interface NmapPortsTableProps {
  engagementId: number
  rows: NmapPortRow[]
  loading: boolean
  sort: PortSortKey
  dir: "asc" | "desc"
  onSort: (key: PortSortKey) => void
}

export default function NmapPortsTable({
  engagementId,
  rows,
  loading,
  sort,
  dir,
  onSort,
}: NmapPortsTableProps) {
  const [expanded, setExpanded] = useState<number | null>(null)
  const [scriptOutput, setScriptOutput] = useState<string | null>(null)

  // Script output is not part of the table payload; load it for the open row.
  useEffect(() => {
    if (expanded === null) return
    const row = rows.find((r) => r.id === expanded)
    if (!row?.scripts) {
      setScriptOutput("")
      return
    }
    let cancelled = false
    setScriptOutput(null)
    api.getNmapPortDetail(engagementId, expanded)
      .then((d) => { if (!cancelled) setScriptOutput(d.script_output) })
      .catch(() => { if (!cancelled) setScriptOutput("") })
    return () => { cancelled = true }
  }, [expanded, engagementId, rows])

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/40">
            <tr>
              <th className="w-8" />
              {COLUMNS.map((col) => (
                <th
                  key={col.key}
                  onClick={() => onSort(col.key)}
                  className={`px-3 py-2 text-left font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none ${col.className || ""}`}
                >
                  <span className="inline-flex items-center gap-1">
                    {col.label}
                    {sort === col.key && (
                      dir === "asc"
                        ? <ChevronUp className="w-3 h-3" />
                        : <ChevronDown className="w-3 h-3" />
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={COLUMNS.length + 1} className="px-3 py-8 text-center text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin inline" />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={COLUMNS.length + 1} className="px-3 py-8 text-center text-muted-foreground">
                  No ports match these filters.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <Fragment key={row.id}>
                  <tr
                    onClick={() => setExpanded(expanded === row.id ? null : row.id)}
                    className="group hover:bg-accent/50 cursor-pointer"
                  >
                    <td className="pl-3 text-muted-foreground">
                      {expanded === row.id
                        ? <ChevronDown className="w-3.5 h-3.5" />
                        : <ChevronRight className="w-3.5 h-3.5" />}
                    </td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-1">
                        <span className="font-mono">{row.ip}</span>
                        <CopyButton value={row.ip} label="Copy IP" />
                      </span>
                      {row.hostname && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground max-w-[16rem]">
                          <span className="truncate">{row.hostname}</span>
                          <CopyButton value={row.hostname} label="Copy hostname" />
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono">{row.port}</td>
                    <td className="px-3 py-2 text-muted-foreground">{row.protocol}</td>
                    <td className="px-3 py-2">
                      <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${stateClass(row.state)}`}>
                        {row.state}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {row.service || <span className="text-muted-foreground">—</span>}
                      {row.tunnel && (
                        <span className="ml-1.5 px-1 py-0.5 rounded bg-purple-500/15 text-purple-400 text-[10px] uppercase">
                          {row.tunnel}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 max-w-[14rem] truncate" title={row.product}>
                      {row.product || <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-2 max-w-[12rem] truncate" title={row.version}>
                      {row.version || <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-2 max-w-[12rem] truncate text-muted-foreground" title={row.os_name}>
                      {row.os_name || "—"}
                    </td>
                    <td className="px-3 py-2 max-w-[10rem] truncate text-xs text-muted-foreground" title={row.scan_name}>
                      {row.scan_name}
                    </td>
                  </tr>

                  {expanded === row.id && (
                    <tr className="bg-muted/20">
                      <td />
                      <td colSpan={COLUMNS.length} className="px-3 py-3">
                        <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-2 text-xs">
                          <Detail label="Reason" value={row.reason} />
                          <Detail label="Detection" value={row.method} />
                          <Detail label="Confidence" value={row.confidence ? `${row.confidence}/10` : ""} />
                          <Detail label="Extra info" value={row.extrainfo} />
                          <Detail label="Service OS" value={row.ostype} />
                          <Detail label="MAC" value={row.mac ? `${row.mac}${row.mac_vendor ? ` (${row.mac_vendor})` : ""}` : ""} />
                          <Detail
                            label="OS match"
                            value={row.os_name ? `${row.os_name} (${row.os_accuracy}%)` : ""}
                          />
                          <Detail label="CPE" value={row.cpe} />
                        </dl>
                        {row.scripts && (
                          <div className="mt-3">
                            <p className="text-xs font-medium text-muted-foreground mb-1">
                              Script output ({row.scripts})
                            </p>
                            {scriptOutput === null ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
                            ) : (
                              <pre className="max-h-64 overflow-auto p-2 rounded bg-background border border-border text-xs whitespace-pre-wrap break-all">
                                {scriptOutput}
                              </pre>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  if (!value) return null
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-all">{value}</dd>
    </div>
  )
}
