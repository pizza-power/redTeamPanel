import { useState, useEffect, useCallback } from "react"
import { useParams, useNavigate, useSearchParams } from "react-router-dom"
import { Plus, ArrowLeft, ClipboardList, StickyNote, FileDown, Clock, FileCheck, CalendarRange, Database } from "lucide-react"
import Layout from "@/components/Layout"
import SearchBar from "@/components/SearchBar"
import FindingsTable from "@/components/FindingsTable"
import Pagination from "@/components/Pagination"
import TemplateSelector from "@/components/TemplateSelector"
import EngagementNotes from "@/components/EngagementNotes"
import EngagementTimeline from "@/components/EngagementTimeline"
import EngagementSchedule from "@/components/EngagementSchedule"
import EngagementTestPlan from "@/components/EngagementTestPlan"
import EngagementData from "@/components/EngagementData"
import type { Finding, PaginatedResponse, Engagement } from "@/types"
import { FINDING_TYPES, SEVERITIES, STATUSES } from "@/types"
import { api } from "@/lib/api"
import { longDate } from "@/lib/dates"

type Tab = "findings" | "schedule" | "data" | "notes" | "timeline" | "testplan"

export default function EngagementPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const engagementId = Number(id)

  const activeTab = (searchParams.get("tab") as Tab) || "findings"
  const setActiveTab = (tab: Tab) => {
    setSearchParams(tab === "findings" ? {} : { tab })
  }

  const [engagement, setEngagement] = useState<Engagement | null>(null)
  const [data, setData] = useState<PaginatedResponse<Finding> | null>(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [typeFilter, setTypeFilter] = useState("")
  const [severityFilter, setSeverityFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState("")

  const loadFindings = useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, string> = {
        page: String(page),
        limit: "20",
      }
      if (search) params.search = search
      if (typeFilter) params.type = typeFilter
      if (severityFilter) params.severity = severityFilter
      if (statusFilter) params.status = statusFilter

      const result = await api.getFindings(engagementId, params)
      setData(result)
    } finally {
      setLoading(false)
    }
  }, [engagementId, page, search, typeFilter, severityFilter, statusFilter])

  useEffect(() => {
    api.getEngagement(engagementId).then(setEngagement)
  }, [engagementId])

  useEffect(() => {
    if (activeTab === "findings") loadFindings()
  }, [loadFindings, activeTab])

  useEffect(() => { setPage(1) }, [search, typeFilter, severityFilter, statusFilter])

  const handleDelete = async (findingId: number) => {
    await api.deleteFinding(findingId)
    loadFindings()
  }

  const tabClass = (tab: Tab) =>
    `flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
      activeTab === tab
        ? "border-primary text-foreground"
        : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
    }`

  return (
    <Layout>
      <div className="mb-6">
        <button
          onClick={() => navigate("/")}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-3 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Engagements
        </button>

        {engagement && (
          <div className="mb-4">
            <h1 className="text-2xl font-bold">{engagement.name}</h1>
            {engagement.description && (
              <p className="text-sm text-muted-foreground mt-1">{engagement.description}</p>
            )}
            {(engagement.start_date || engagement.end_date) && (
              <p className="text-sm text-muted-foreground mt-1">
                {engagement.start_date && engagement.end_date && engagement.start_date !== engagement.end_date
                  ? `${longDate(engagement.start_date)} – ${longDate(engagement.end_date)}`
                  : longDate(engagement.start_date || engagement.end_date)}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-1 border-b border-border min-w-0 overflow-x-auto">
            <button className={tabClass("findings")} onClick={() => setActiveTab("findings")}>
              <ClipboardList className="w-4 h-4" />
              Findings
            </button>
            <button className={tabClass("schedule")} onClick={() => setActiveTab("schedule")}>
              <CalendarRange className="w-4 h-4" />
              Schedule
            </button>
            <button className={tabClass("data")} onClick={() => setActiveTab("data")}>
              <Database className="w-4 h-4" />
              Data
            </button>
            <button className={tabClass("notes")} onClick={() => setActiveTab("notes")}>
              <StickyNote className="w-4 h-4" />
              Notes
            </button>
            <button className={tabClass("timeline")} onClick={() => setActiveTab("timeline")}>
              <Clock className="w-4 h-4" />
              Log
            </button>
            <button className={tabClass("testplan")} onClick={() => setActiveTab("testplan")}>
              <FileCheck className="w-4 h-4" />
              Test Plan
            </button>
          </div>

          {activeTab === "findings" && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => api.exportFindingsCSV(engagementId)}
                className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg bg-card hover:bg-accent text-sm transition-colors cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                Export CSV
              </button>
              <TemplateSelector engagementId={engagementId} onCreated={loadFindings} />
              <button
                onClick={() => navigate(`/engagements/${engagementId}/findings/new`)}
                className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-sm font-medium transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                New Finding
              </button>
            </div>
          )}
        </div>
      </div>

      {activeTab === "findings" && (
        <>
          <div className="flex flex-col sm:flex-row gap-3 mb-4">
            <div className="flex-1">
              <SearchBar
                value={search}
                onChange={setSearch}
                placeholder="Search findings by title, notes, location..."
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-2 bg-card border border-input rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
            >
              <option value="">All Types</option>
              {FINDING_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="px-3 py-2 bg-card border border-input rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
            >
              <option value="">All Severities</option>
              {SEVERITIES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 bg-card border border-input rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
            >
              <option value="">All Statuses</option>
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="text-center py-12 text-muted-foreground">Loading...</div>
          ) : (
            <>
              <FindingsTable findings={data?.data || []} onDelete={handleDelete} />
              {data && (
                <Pagination
                  page={data.page}
                  totalPages={data.total_pages}
                  total={data.total}
                  onPageChange={setPage}
                />
              )}
            </>
          )}
        </>
      )}

      {activeTab === "schedule" && (
        <EngagementSchedule
          engagementId={engagementId}
          engagement={engagement}
          onEngagementChange={setEngagement}
        />
      )}

      {activeTab === "data" && (
        <EngagementData engagementId={engagementId} />
      )}

      {activeTab === "notes" && (
        <EngagementNotes engagementId={engagementId} />
      )}

      {activeTab === "timeline" && (
        <EngagementTimeline engagementId={engagementId} engagement={engagement} />
      )}

      {activeTab === "testplan" && (
        <EngagementTestPlan engagementId={engagementId} />
      )}
    </Layout>
  )
}
