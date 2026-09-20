import { useState, useEffect, useRef } from "react"
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react"
import {
  parseDate, toISO, today, isSameDay, longDate,
  startOfMonth, addMonths, monthGrid,
} from "@/lib/dates"

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"]

interface DatePickerProps {
  value: string
  onChange: (iso: string) => void
  /** Earliest selectable date, as YYYY-MM-DD. */
  min?: string
  placeholder?: string
  clearable?: boolean
}

export default function DatePicker({
  value,
  onChange,
  min,
  placeholder = "Pick a date",
  clearable = true,
}: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => startOfMonth(parseDate(value) || today()))
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    const onPointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }

    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  const selected = parseDate(value)
  const minDate = min ? parseDate(min) : null
  const now = today()
  const cells = monthGrid(month)

  const select = (d: Date) => {
    onChange(toISO(d))
    setOpen(false)
  }

  // Opening always lands on the month of the current value.
  const toggle = () => {
    if (open) {
      setOpen(false)
      return
    }
    setMonth(startOfMonth(selected || now))
    setOpen(true)
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={toggle}
        className="w-full flex items-center gap-2 px-3 py-2 bg-card border border-input rounded-lg text-sm
          text-left hover:border-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
      >
        <Calendar className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        <span className={selected ? "" : "text-muted-foreground"}>
          {selected ? longDate(value) : placeholder}
        </span>
      </button>

      {open && (
        <div className="absolute z-50 mt-1 p-2 bg-card border border-border rounded-xl shadow-xl w-[17rem]">
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={() => setMonth(addMonths(month, -1))}
              className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold">
              {month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
            </span>
            <button
              type="button"
              onClick={() => setMonth(addMonths(month, 1))}
              className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 mb-1">
            {WEEKDAYS.map((d, i) => (
              <div key={i} className="text-center text-[10px] font-semibold text-muted-foreground/70 py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((d, i) => {
              const outside = d.getMonth() !== month.getMonth()
              const isSelected = selected ? isSameDay(d, selected) : false
              const isToday = isSameDay(d, now)
              const disabled = minDate ? d < minDate : false

              return (
                <button
                  key={i}
                  type="button"
                  disabled={disabled}
                  onClick={() => select(d)}
                  className={`h-8 rounded-md text-xs transition-colors ${
                    disabled
                      ? "text-muted-foreground/25 cursor-not-allowed"
                      : "cursor-pointer hover:bg-accent"
                  } ${outside && !isSelected ? "text-muted-foreground/40" : ""} ${
                    isSelected
                      ? "bg-primary text-primary-foreground font-semibold hover:bg-primary"
                      : isToday
                        ? "ring-1 ring-primary/60 text-primary font-semibold"
                        : ""
                  }`}
                >
                  {d.getDate()}
                </button>
              )
            })}
          </div>

          <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/60">
            <button
              type="button"
              onClick={() => select(now)}
              className="px-2 py-1 rounded text-xs text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
            >
              Today
            </button>
            {clearable && value && (
              <button
                type="button"
                onClick={() => { onChange(""); setOpen(false) }}
                className="flex items-center gap-1 px-2 py-1 rounded text-xs text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
              >
                <X className="w-3 h-3" />
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
