import { useStore } from '../store'
import type { Aspect } from '../types'

const SIZES: { id: Aspect; label: string; desc: string; w: number; h: number }[] = [
  { id: '4:5', label: 'Portrait 4:5', desc: 'Cards, Instagram & Facebook posts', w: 40, h: 50 },
  { id: '9:16', label: 'Story 9:16', desc: 'Full phone screen, WhatsApp & Instagram status', w: 34, h: 60 },
  { id: '1:1', label: 'Square 1:1', desc: 'Profile pictures, chats & feeds', w: 46, h: 46 },
]

/** Step 1: output size only (Picture / Video is the switch at the top right). */
export function ModeSelector() {
  const aspect = useStore((s) => s.aspect)
  const set = useStore((s) => s.set)
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {SIZES.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={aspect === o.id}
          onClick={() => set({ aspect: o.id })}
          className={`card flex items-center gap-4 p-4 text-left transition hover:bg-pine-600/80 sm:flex-col sm:text-center ${aspect === o.id ? 'bg-pine-600/80 ring-2 ring-gold' : ''}`}
        >
          <div className="grid h-16 w-14 shrink-0 place-items-center">
            <div className={`rounded-md ring-2 ${aspect === o.id ? 'bg-gold/30 ring-gold' : 'bg-white/10 ring-white/40'}`} style={{ width: o.w, height: o.h }} />
          </div>
          <div>
            <div className="font-semibold">{o.label}</div>
            <p className="text-xs text-white/70">{o.desc}</p>
          </div>
        </button>
      ))}
    </div>
  )
}
