import { ChevronDown, ChevronUp, Loader2 } from "lucide-react"
import CopyButton from "@/components/CopyButton"
import type { NmapHostRow } from "@/types"

export type HostSortKey =
  | "ip" | "hostname" | "status" | "open_ports" | "total_ports"
  | "os_name" | "mac_vendor" | "scan"

const COLUMNS: { key: HostSortKey; label: string; className?: string }[] = [
  { key: "ip", label: "Host" },
  { key: "status", label: "Status", className: "w-24" },
  { key: "open_ports", label: "Open", className: "w-20" },
  { key: "total_ports", label: "Reported", className: "w-24" },
  { key: "os_name", label: "OS" },
  { key: "mac_vendor", label: "MAC vendor" },
  { key: "scan", label: "Scan" },
]

interface NmapHostsTableProps {
  rows: NmapHostRow[]
  loading: boolean
  sort: HostSortKey
  dir: "asc" | "desc"
  onSort: (key: HostSortKey) => void
  onDrillDown: (ip: string) => void
}

export default function NmapHostsTable({
  rows,
  loading,
  sort,
  dir,
  onSort,
  onDrillDown,
}: NmapHostsTableProps) {
  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/40">
            <tr>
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
                <td colSpan={COLUMNS.length} className="px-3 py-8 text-center text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin inline" />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={COLUMNS.length} className="px-3 py-8 text-center text-muted-foreground">
                  No hosts match these filters.
                </td>
              </tr>
            ) : (
              rows.map((host) => (
                <tr
                  key={host.id}
                  onClick={() => onDrillDown(host.ip)}
                  title={`Show the ports for ${host.ip}`}
                  className="group hover:bg-accent/50 cursor-pointer"
                >
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-1">
                      <span className="font-mono">{host.ip}</span>
                      <CopyButton value={host.ip} label="Copy IP" />
                    </span>
                    {host.hostname && (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground max-w-[18rem]">
                        <span className="truncate">{host.hostname}</span>
                        <CopyButton value={host.hostname} label="Copy hostname" />
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`px-1.5 py-0.5 rounded text-xs font-medium ${
                        host.status === "up"
                          ? "bg-green-500/15 text-green-400"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {host.status || "—"}
                    </span>
                  </td>
                  <td className="px-3 py-2 tabular-nums font-medium">
                    {host.open_ports > 0
                      ? host.open_ports
                      : <span className="text-muted-foreground font-normal">0</span>}
                  </td>
                  <td className="px-3 py-2 tabular-nums text-muted-foreground">{host.total_ports}</td>
                  <td className="px-3 py-2 max-w-[18rem] truncate" title={host.os_name}>
                    {host.os_name
                      ? <>
                          {host.os_name}
                          {host.os_accuracy > 0 && (
                            <span className="text-muted-foreground"> ({host.os_accuracy}%)</span>
                          )}
                        </>
                      : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="px-3 py-2 max-w-[12rem] truncate text-muted-foreground" title={host.mac_vendor}>
                    {host.mac_vendor || "—"}
                  </td>
                  <td className="px-3 py-2 max-w-[10rem] truncate text-xs text-muted-foreground" title={host.scan_name}>
                    {host.scan_name}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
