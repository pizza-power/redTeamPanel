import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react"
import {
  ChevronDown,
  Download,
  FileDown,
  Loader2,
  Network,
  Search,
  Server,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import DataTablePagination from "@/components/DataTablePagination"
import HostFilterInput from "@/components/HostFilterInput"
import NmapHostsTable, { type HostSortKey } from "@/components/NmapHostsTable"
import NmapPortsTable, { type PortSortKey } from "@/components/NmapPortsTable"
import { api } from "@/lib/api"
import type {
  NmapFacets,
  NmapHostRow,
  NmapImportJob,
  NmapPortRow,
  NmapScan,
} from "@/types"

interface NmapDataProps {
  engagementId: number
}

type View = "hosts" | "ports"

const EXPORTS: { format: "csv" | "json" | "targets" | "hosts"; label: string; hint: string }[] = [
  { format: "csv", label: "CSV", hint: "Every column, for spreadsheets" },
  { format: "json", label: "JSON", hint: "Full records including script output" },
  { format: "targets", label: "Target list", hint: "host:port per line" },
  { format: "hosts", label: "Host list", hint: "Unique IPs, one per line" },
]

const SCANS_COLLAPSED = 5

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export default function NmapData({ engagementId }: NmapDataProps) {
  const [view, setView] = useState<View>("hosts")

  const [scans, setScans] = useState<NmapScan[]>([])
  const [scanTotal, setScanTotal] = useState(0)
  const [scansExpanded, setScansExpanded] = useState(false)
  const [jobs, setJobs] = useState<NmapImportJob[]>([])
  const [facets, setFacets] = useState<NmapFacets>({
    states: [], protocols: [], services: [], host_count: 0, port_count: 0,
  })

  const [portRows, setPortRows] = useState<NmapPortRow[]>([])
  const [hostRows, setHostRows] = useState<NmapHostRow[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(50)
  const [loading, setLoading] = useState(true)

  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [searchInput, setSearchInput] = useState("")
  const [search, setSearch] = useState("")
  const [deepSearch, setDeepSearch] = useState(false)
  const [scanFilter, setScanFilter] = useState("")
  const [states, setStates] = useState<string[]>([])
  const [protocols, setProtocols] = useState<string[]>([])
  const [service, setService] = useState("")
  const [target, setTarget] = useState("")
  const [exactHost, setExactHost] = useState("")
  const [portsInput, setPortsInput] = useState("")
  const [ports, setPorts] = useState("")
  const [hasVersion, setHasVersion] = useState(false)
  const [hasScripts, setHasScripts] = useState(false)
  const [hasOpen, setHasOpen] = useState(false)
  const [portSort, setPortSort] = useState<PortSortKey>("ip")
  const [hostSort, setHostSort] = useState<HostSortKey>("ip")
  const [dir, setDir] = useState<"asc" | "desc">("asc")
  const [exportOpen, setExportOpen] = useState(false)

  // Debounced so typing doesn't fire a query per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), 300)
    return () => clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const timer = setTimeout(() => setPorts(portsInput), 300)
    return () => clearTimeout(timer)
  }, [portsInput])

  // One filter object shared by both tables and every export, so a download
  // always matches what's on screen.
  const filterParams = useMemo(() => {
    const params: Record<string, string> = {
      sort: view === "ports" ? portSort : hostSort,
      dir,
    }
    if (search) params.search = search
    if (search && deepSearch) params.deep_search = "1"
    if (scanFilter) params.scan_id = scanFilter
    if (target) params.target = target
    if (exactHost) params.host = exactHost
    if (view === "ports") {
      if (states.length) params.state = states.join(",")
      if (protocols.length) params.protocol = protocols.join(",")
      if (service) params.service = service
      if (ports) params.ports = ports
      if (hasVersion) params.has_version = "1"
      if (hasScripts) params.has_scripts = "1"
    } else if (hasOpen) {
      params.has_open = "1"
    }
    return params
  }, [
    view, portSort, hostSort, dir, search, deepSearch, scanFilter, target, exactHost,
    states, protocols, service, ports, hasVersion, hasScripts, hasOpen,
  ])

  const activeFilterCount = Object.keys(filterParams).filter(
    (k) => k !== "sort" && k !== "dir" && k !== "deep_search"
  ).length

  const loadSidebar = useCallback(async () => {
    const [scanPage, facetList] = await Promise.all([
      api.getNmapScans(engagementId, 1, scansExpanded ? 100 : SCANS_COLLAPSED),
      api.getNmapFacets(engagementId),
    ])
    setScans(scanPage.data)
    setScanTotal(scanPage.total)
    setFacets(facetList)
  }, [engagementId, scansExpanded])

  const loadRows = useCallback(async () => {
    setLoading(true)
    try {
      const params = { ...filterParams, page: String(page), limit: String(limit) }
      if (view === "ports") {
        const res = await api.getNmapPorts(engagementId, params)
        setPortRows(res.data)
        setTotal(res.total)
        setTotalPages(res.total_pages)
      } else {
        const res = await api.getNmapHosts(engagementId, params)
        setHostRows(res.data)
        setTotal(res.total)
        setTotalPages(res.total_pages)
      }
    } catch (err) {
      console.error("Failed to load nmap data:", err)
    } finally {
      setLoading(false)
    }
  }, [engagementId, filterParams, page, limit, view])

  useEffect(() => { loadSidebar() }, [loadSidebar])
  useEffect(() => { loadRows() }, [loadRows])
  useEffect(() => { setPage(1) }, [filterParams, limit, view])

  // Poll while imports are in flight so a multi-gigabyte scan shows progress.
  const activeJobs = jobs.some((j) => j.status === "queued" || j.status === "running")
  useEffect(() => {
    let cancelled = false
    let previousActive = false

    const tick = async () => {
      try {
        const next = await api.getNmapImportJobs(engagementId)
        if (cancelled) return
        setJobs(next)
        const nowActive = next.some((j) => j.status === "queued" || j.status === "running")
        // An import just finished — pull in the new rows and scan record.
        if (previousActive && !nowActive) {
          loadSidebar()
          loadRows()
        }
        previousActive = nowActive
      } catch {
        // Polling failures are not worth surfacing; the next tick retries.
      }
    }

    tick()
    const interval = setInterval(tick, activeJobs ? 1000 : 8000)
    return () => { cancelled = true; clearInterval(interval) }
  }, [engagementId, activeJobs, loadSidebar, loadRows])

  const handleFiles = async (files: FileList | File[]) => {
    if (!files.length) return
    setUploading(true)
    setUploadError(null)
    try {
      const result = await api.uploadNmapScans(engagementId, files)
      if (result.errors?.length) {
        setUploadError(result.errors.map((e) => `${e.file}: ${e.error}`).join(" · "))
      }
      setJobs(await api.getNmapImportJobs(engagementId))
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setUploading(false)
    }
  }

  const handleDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    handleFiles(e.dataTransfer.files)
  }

  const handleDeleteScan = async (scan: NmapScan) => {
    if (!confirm(`Delete ${scan.original_name} and its ${scan.port_count.toLocaleString()} parsed rows?`)) return
    await api.deleteNmapScan(engagementId, scan.id)
    await loadSidebar()
    await loadRows()
  }

  const toggleSort = (key: string) => {
    const current = view === "ports" ? portSort : hostSort
    if (current === key) {
      setDir(dir === "asc" ? "desc" : "asc")
      return
    }
    if (view === "ports") setPortSort(key as PortSortKey)
    else setHostSort(key as HostSortKey)
    setDir("asc")
  }

  const toggleValue = (list: string[], setList: (v: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter((v) => v !== value) : [...list, value])
  }

  const clearFilters = () => {
    setSearchInput("")
    setSearch("")
    setDeepSearch(false)
    setScanFilter("")
    setStates([])
    setProtocols([])
    setService("")
    setTarget("")
    setExactHost("")
    setPortsInput("")
    setPorts("")
    setHasVersion(false)
    setHasScripts(false)
    setHasOpen(false)
  }

  const drillIntoHost = (ip: string) => {
    setExactHost(ip)
    setTarget("")
    setView("ports")
  }

  const chipClass = (active: boolean) =>
    `px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
      active
        ? "border-primary bg-primary/10 text-foreground"
        : "border-input bg-card text-muted-foreground hover:text-foreground"
    }`

  const hasData = facets.host_count > 0 || scanTotal > 0

  return (
    <div className="space-y-4">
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
          accept=".xml,text/xml,application/xml"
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
              Drop nmap XML output here or click to browse
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Files must be nmap XML (<code>nmap -oX</code>). There is no size limit —
              multi-gigabyte scans are parsed in the background.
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

      {jobs.length > 0 && (
        <div className="border border-border rounded-lg divide-y divide-border">
          {jobs.map((job) => {
            const pct = job.bytes_total > 0
              ? Math.min(100, Math.round((job.bytes_read / job.bytes_total) * 100))
              : 0
            return (
              <div key={job.id} className="px-4 py-2.5 text-sm">
                <div className="flex items-center gap-3">
                  <span className="font-medium truncate flex-1 min-w-0">{job.original_name}</span>
                  {job.status === "error" ? (
                    <span className="text-xs text-destructive">{job.error}</span>
                  ) : (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {job.hosts_done.toLocaleString()} hosts · {job.ports_done.toLocaleString()} ports
                      {job.status !== "done" && ` · ${pct}%`}
                    </span>
                  )}
                  {job.status === "done" && (
                    <span className={`text-xs ${job.error ? "text-yellow-400" : "text-green-400"}`}>
                      {job.error ? "partial" : "imported"}
                    </span>
                  )}
                  {(job.status === "done" || job.status === "error") && (
                    <button
                      onClick={async () => {
                        await api.dismissNmapImportJob(engagementId, job.id)
                        setJobs(jobs.filter((j) => j.id !== job.id))
                      }}
                      className="cursor-pointer"
                      title="Dismiss"
                    >
                      <X className="w-3.5 h-3.5 text-muted-foreground hover:text-foreground" />
                    </button>
                  )}
                </div>
                {job.status === "done" && job.error && (
                  <p className="mt-1 text-xs text-yellow-400">{job.error}</p>
                )}
                {job.status !== "done" && job.status !== "error" && (
                  <div className="mt-1.5 h-1 rounded bg-muted overflow-hidden">
                    <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {scans.length > 0 && (
        <div className="border border-border rounded-lg divide-y divide-border">
          {scans.map((scan) => {
            const active = scanFilter === String(scan.id)
            return (
              <div
                key={scan.id}
                onClick={() => setScanFilter(active ? "" : String(scan.id))}
                title={active ? "Clear this scan filter" : "Filter the table to this scan"}
                className={`flex items-center gap-3 px-4 py-2.5 text-sm cursor-pointer transition-colors ${
                  active ? "bg-primary/10" : "hover:bg-accent/50"
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium truncate">{scan.original_name}</span>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {scan.hosts_up.toLocaleString()} up · {scan.port_count.toLocaleString()} ports · {formatBytes(scan.size_bytes)}
                    </span>
                    {active && (
                      <span className="text-[10px] uppercase tracking-wide text-primary font-semibold">
                        filtering
                      </span>
                    )}
                  </div>
                  <code className="text-xs text-muted-foreground block truncate">{scan.args}</code>
                </div>
                <span className="text-xs text-muted-foreground hidden lg:block whitespace-nowrap">
                  {scan.started}
                </span>
                <a
                  href={api.nmapRawUrl(engagementId, scan.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="p-1.5 rounded-md border border-input hover:bg-accent"
                  title="Download original XML"
                >
                  <Download className="w-3.5 h-3.5" />
                </a>
                <button
                  onClick={(e) => { e.stopPropagation(); handleDeleteScan(scan) }}
                  className="p-1.5 rounded-md border border-input hover:bg-accent text-destructive cursor-pointer"
                  title="Delete scan"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )
          })}

          {scanTotal > SCANS_COLLAPSED && (
            <button
              onClick={() => setScansExpanded(!scansExpanded)}
              className="w-full px-4 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-accent/50 cursor-pointer text-left"
            >
              {scansExpanded
                ? `Show only the ${SCANS_COLLAPSED} most recent`
                : `Show all ${scanTotal.toLocaleString()} scans`}
            </button>
          )}
        </div>
      )}

      {hasData && (
        <>
          <div className="space-y-3">
            <div className="flex flex-col lg:flex-row gap-3">
              <div className="flex items-center gap-1 p-1 bg-muted/40 rounded-lg w-fit shrink-0">
                <button
                  onClick={() => setView("hosts")}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                    view === "hosts" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Server className="w-3.5 h-3.5" />
                  Hosts
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {facets.host_count.toLocaleString()}
                  </span>
                </button>
                <button
                  onClick={() => setView("ports")}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                    view === "ports" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Network className="w-3.5 h-3.5" />
                  Ports
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {facets.port_count.toLocaleString()}
                  </span>
                </button>
              </div>

              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={view === "ports"
                    ? "Search hosts, services, versions, CPEs..."
                    : "Search hosts, hostnames, OS, MAC vendors..."}
                  className="w-full pl-9 pr-3 py-2 bg-card border border-input rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              <div className="relative shrink-0">
                <button
                  onClick={() => setExportOpen(!exportOpen)}
                  className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg bg-card hover:bg-accent text-sm transition-colors cursor-pointer"
                >
                  <FileDown className="w-4 h-4" />
                  Export
                  <ChevronDown className="w-3 h-3" />
                </button>
                {exportOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setExportOpen(false)} />
                    <div className="absolute right-0 mt-1 w-64 bg-card border border-border rounded-lg shadow-lg z-20 py-1">
                      <p className="px-3 py-1.5 text-xs text-muted-foreground border-b border-border">
                        Exports every port row matching your filters
                      </p>
                      {EXPORTS.map((option) => (
                        <button
                          key={option.format}
                          onClick={() => {
                            // Exports are always port-shaped; drop the host sort key.
                            const { sort, ...rest } = filterParams
                            void sort
                            api.exportNmapData(
                              engagementId,
                              view === "ports" ? filterParams : rest,
                              option.format
                            )
                            setExportOpen(false)
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-accent cursor-pointer"
                        >
                          <span className="text-sm">{option.label}</span>
                          <span className="block text-xs text-muted-foreground">{option.hint}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <HostFilterInput
                engagementId={engagementId}
                value={target}
                onChange={(next) => { setTarget(next); setExactHost("") }}
              />

              {exactHost && (
                <button
                  onClick={() => setExactHost("")}
                  className={chipClass(true)}
                  title="Clear the drill-down and show all hosts"
                >
                  <span className="font-mono">{exactHost}</span>
                  <X className="w-3 h-3 inline ml-1" />
                </button>
              )}

              {view === "ports" && (
                <>
                  {facets.states.map((s) => (
                    <button
                      key={s}
                      onClick={() => toggleValue(states, setStates, s)}
                      className={chipClass(states.includes(s))}
                    >
                      {s}
                    </button>
                  ))}

                  {facets.protocols.length > 1 && facets.protocols.map((p) => (
                    <button
                      key={p}
                      onClick={() => toggleValue(protocols, setProtocols, p)}
                      className={chipClass(protocols.includes(p))}
                    >
                      {p}
                    </button>
                  ))}

                  <select
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    className="px-2.5 py-1 bg-card border border-input rounded-md text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="">All services</option>
                    {facets.services.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>

                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Ports</span>
                    <input
                      value={portsInput}
                      onChange={(e) => setPortsInput(e.target.value.replace(/[^\d,\-\s]/g, ""))}
                      placeholder="22,80,8000-9000"
                      title="Single ports, comma-separated lists, and ranges — same syntax as nmap"
                      className="w-40 px-2 py-1 bg-card border border-input rounded-md text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                  </div>

                  <button onClick={() => setHasVersion(!hasVersion)} className={chipClass(hasVersion)}>
                    Has version
                  </button>
                  <button onClick={() => setHasScripts(!hasScripts)} className={chipClass(hasScripts)}>
                    Has scripts
                  </button>
                  {search && (
                    <button
                      onClick={() => setDeepSearch(!deepSearch)}
                      className={chipClass(deepSearch)}
                      title="Also search NSE script output — slower on large scans"
                    >
                      Search script output
                    </button>
                  )}
                </>
              )}

              {view === "hosts" && (
                <button onClick={() => setHasOpen(!hasOpen)} className={chipClass(hasOpen)}>
                  Has open ports
                </button>
              )}

              {activeFilterCount > 0 && (
                <button
                  onClick={clearFilters}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Clear {activeFilterCount}
                </button>
              )}
            </div>
          </div>

          {view === "ports" ? (
            <NmapPortsTable
              engagementId={engagementId}
              rows={portRows}
              loading={loading}
              sort={portSort}
              dir={dir}
              onSort={toggleSort}
            />
          ) : (
            <NmapHostsTable
              rows={hostRows}
              loading={loading}
              sort={hostSort}
              dir={dir}
              onSort={toggleSort}
              onDrillDown={drillIntoHost}
            />
          )}

          <DataTablePagination
            page={page}
            totalPages={totalPages}
            total={total}
            limit={limit}
            noun={view === "ports" ? "ports" : "hosts"}
            onPageChange={setPage}
            onLimitChange={setLimit}
          />
        </>
      )}
    </div>
  )
}
