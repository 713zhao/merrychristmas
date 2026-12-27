import { useEffect, useRef } from 'react'
import { daysUntil, upcomingFestivals } from '../festivals'
import { useStore } from '../store'

const when = (days: number | null) =>
  days == null ? 'any day' : days <= 0 ? (days < 0 ? 'this week' : 'today!') : days === 1 ? 'tomorrow' : days < 60 ? `in ${days} days` : ''

/** Festival chips in calendar order, starting with the one coming up next. */
export function FestivalBar({ className = '' }: { className?: string }) {
  const festival = useStore((s) => s.festival)
  const setFestival = useStore((s) => s.setFestival)
  const list = upcomingFestivals()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [festival])
  return (
    <div ref={ref} role="toolbar" aria-label="Festival" className={`flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] ${className}`}>
      {list.map((f, i) => {
        const on = f.id === festival
        const label = when(daysUntil(f))
        return (
          <button
            key={f.id}
            type="button"
            aria-pressed={on}
            onClick={() => setFestival(f.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition ${
              on ? 'bg-gold text-pine-900 ring-gold' : 'bg-black/25 text-white/80 ring-white/10 hover:bg-white/10'
            }`}
          >
            <span className="text-base leading-none">{f.emoji}</span>
            <span className="whitespace-nowrap">{f.name}</span>
            {label && <span className={`whitespace-nowrap text-xs ${on ? 'text-pine-900/70' : i === 0 ? 'text-gold-300' : 'text-white/50'}`}>{label}</span>}
          </button>
        )
      })}
    </div>
  )
}
