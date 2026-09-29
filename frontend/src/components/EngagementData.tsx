import { useState } from "react"
import { FolderOpen, Radar } from "lucide-react"
import EngagementFiles from "@/components/EngagementFiles"
import NmapData from "@/components/NmapData"

interface EngagementDataProps {
  engagementId: number
}

// Each entry becomes a sub-tab under Data; add new tool parsers here.
const SOURCES = [
  { id: "nmap", label: "Nmap", icon: Radar },
  { id: "files", label: "Files", icon: FolderOpen },
] as const

type SourceId = (typeof SOURCES)[number]["id"]

export default function EngagementData({ engagementId }: EngagementDataProps) {
  const [source, setSource] = useState<SourceId>("nmap")

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 p-1 bg-muted/40 rounded-lg w-fit">
        {SOURCES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setSource(id)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer ${
              source === id
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {source === "nmap" && <NmapData engagementId={engagementId} />}
      {source === "files" && <EngagementFiles engagementId={engagementId} />}
    </div>
  )
}
