import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'

interface BannerRotationControlsProps {
  index: number
  count: number
  onSelect: (index: number) => void
  paused: boolean
  onTogglePause: () => void
  className?: string
}

export function BannerRotationControls({
  index,
  count,
  onSelect,
  paused,
  onTogglePause,
  className = '',
}: BannerRotationControlsProps) {
  if (count < 2) return null

  return (
    <nav
      aria-label="Promotional banners"
      className={`inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-ink/80 p-1.5 text-white shadow-lg shadow-black/15 backdrop-blur-md ${className}`}
    >
      <span className="flex items-center gap-1 px-2 font-mono text-[11px] tabular-nums" aria-live="polite">
        <span className="font-semibold">{String(index + 1).padStart(2, '0')}</span>
        <span className="text-white/45">/</span>
        <span className="text-white/65">{String(count).padStart(2, '0')}</span>
      </span>
      <span className="h-1 w-10 overflow-hidden rounded-full bg-white/25" aria-hidden="true">
        <span
          className="block h-full origin-left rounded-full bg-white transition-transform duration-300"
          style={{ transform: `scaleX(${(index + 1) / count})` }}
        />
      </span>
      <button
        type="button"
        aria-label={paused ? 'Resume banner rotation' : 'Pause banner rotation'}
        aria-pressed={paused}
        onClick={onTogglePause}
        className="inline-flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        {paused
          ? <Play className="h-3.5 w-3.5" aria-hidden="true" />
          : <Pause className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
      <button
        type="button"
        aria-label="Previous banner"
        onClick={() => onSelect(index === 0 ? count - 1 : index - 1)}
        className="inline-flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Next banner"
        onClick={() => onSelect((index + 1) % count)}
        className="inline-flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="sr-only">
        Banner {index + 1} of {count}
      </span>
    </nav>
  )
}
