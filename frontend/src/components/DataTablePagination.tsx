import { useEffect, useState } from "react"
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
} from "lucide-react"

interface DataTablePaginationProps {
  page: number
  totalPages: number
  total: number
  limit: number
  noun: string
  onPageChange: (page: number) => void
  onLimitChange: (limit: number) => void
}

const PAGE_SIZES = [50, 100, 250, 500]

export default function DataTablePagination({
  page,
  totalPages,
  total,
  limit,
  noun,
  onPageChange,
  onLimitChange,
}: DataTablePaginationProps) {
  const [jump, setJump] = useState(String(page))

  useEffect(() => { setJump(String(page)) }, [page])

  const go = () => {
    const target = Number(jump)
    if (!Number.isFinite(target)) {
      setJump(String(page))
      return
    }
    onPageChange(Math.min(Math.max(1, Math.trunc(target)), totalPages))
  }

  const buttonClass =
    "p-1.5 rounded-md border border-input bg-card hover:bg-accent disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"

  const first = total === 0 ? 0 : (page - 1) * limit + 1
  const last = Math.min(page * limit, total)

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-4 text-sm">
      <span className="text-muted-foreground">
        {total === 0
          ? `No ${noun}`
          : `${first.toLocaleString()}–${last.toLocaleString()} of ${total.toLocaleString()} ${noun}`}
      </span>

      <div className="flex items-center gap-3">
        <label className="flex items-center gap-1.5 text-muted-foreground">
          Rows
          <select
            value={limit}
            onChange={(e) => onLimitChange(Number(e.target.value))}
            className="px-2 py-1 bg-card border border-input rounded-md text-xs focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
        </label>

        {totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            <button onClick={() => onPageChange(1)} disabled={page <= 1} className={buttonClass} title="First page">
              <ChevronFirst className="w-4 h-4" />
            </button>
            <button onClick={() => onPageChange(page - 1)} disabled={page <= 1} className={buttonClass} title="Previous page">
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* A jump box, because 12,000 pages is not reachable by arrows. */}
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <input
                value={jump}
                onChange={(e) => setJump(e.target.value.replace(/\D/g, ""))}
                onBlur={go}
                onKeyDown={(e) => e.key === "Enter" && go()}
                aria-label="Page number"
                className="w-16 px-2 py-1 bg-card border border-input rounded-md text-xs text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
              />
              of {totalPages.toLocaleString()}
            </span>

            <button onClick={() => onPageChange(page + 1)} disabled={page >= totalPages} className={buttonClass} title="Next page">
              <ChevronRight className="w-4 h-4" />
            </button>
            <button onClick={() => onPageChange(totalPages)} disabled={page >= totalPages} className={buttonClass} title="Last page">
              <ChevronLast className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
