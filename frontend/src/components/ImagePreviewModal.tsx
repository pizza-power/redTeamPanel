import { useEffect, useCallback } from "react"
import { X, ChevronLeft, ChevronRight, Download } from "lucide-react"

interface ImagePreviewModalProps {
  src: string
  alt: string
  downloadUrl: string
  onClose: () => void
  onPrev?: () => void
  onNext?: () => void
  hasPrev?: boolean
  hasNext?: boolean
}

export default function ImagePreviewModal({
  src,
  alt,
  downloadUrl,
  onClose,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
}: ImagePreviewModalProps) {
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
      if (e.key === "ArrowLeft" && hasPrev && onPrev) onPrev()
      if (e.key === "ArrowRight" && hasNext && onNext) onNext()
    },
    [onClose, onPrev, onNext, hasPrev, hasNext]
  )

  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", handleKeyDown)
      document.body.style.overflow = ""
    }
  }, [handleKeyDown])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80"
      onClick={onClose}
    >
      <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
        <a
          href={downloadUrl}
          onClick={(e) => e.stopPropagation()}
          className="p-2 rounded-lg bg-card/80 hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
          title="Download"
        >
          <Download className="w-5 h-5" />
        </a>
        <button
          onClick={onClose}
          className="p-2 rounded-lg bg-card/80 hover:bg-card text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10">
        <p className="text-sm text-muted-foreground bg-card/80 px-3 py-1.5 rounded-lg max-w-md truncate">
          {alt}
        </p>
      </div>

      {hasPrev && onPrev && (
        <button
          onClick={(e) => { e.stopPropagation(); onPrev() }}
          className="absolute left-4 top-1/2 -translate-y-1/2 p-2 rounded-lg bg-card/80 hover:bg-card text-muted-foreground hover:text-foreground transition-colors cursor-pointer z-10"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}

      {hasNext && onNext && (
        <button
          onClick={(e) => { e.stopPropagation(); onNext() }}
          className="absolute right-4 top-1/2 -translate-y-1/2 p-2 rounded-lg bg-card/80 hover:bg-card text-muted-foreground hover:text-foreground transition-colors cursor-pointer z-10"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      )}

      <img
        src={src}
        alt={alt}
        onClick={(e) => e.stopPropagation()}
        className="max-w-[90vw] max-h-[85vh] object-contain rounded-lg"
      />
    </div>
  )
}
