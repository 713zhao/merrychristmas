import { useRef, useState, type ReactNode } from 'react'

export function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-4 space-y-3">
      <div>
        <h3 className="label">{title}</h3>
        {hint && <p className="mt-1 text-sm text-white/70">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

export function Chips<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { id: T; label: ReactNode }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          className={`chip ${value === o.id ? 'chip-on' : 'chip-off'}`}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2">
      <span className="text-sm">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-cranberry' : 'bg-white/20'}`}
      >
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-snow transition-all ${checked ? 'left-6' : 'left-1'}`} />
      </button>
    </label>
  )
}

export function Slider({
  label, value, min, max, step = 0.01, onChange, format,
}: {
  label: string; value: number; min: number; max: number; step?: number
  onChange: (v: number) => void; format?: (v: number) => string
}) {
  return (
    <label className="block space-y-1">
      <span className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="text-white/60 tabular-nums">{format ? format(value) : Math.round(value * 100) + '%'}</span>
      </span>
      <input type="range" className="w-full h-8" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

/** Drag-and-drop + click file picker. */
export function DropZone({
  accept, onFile, label, sub,
}: { accept: string; onFile: (f: File) => void; label: ReactNode; sub?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const f = e.dataTransfer.files?.[0]
        if (f) onFile(f)
      }}
      className={`flex min-h-20 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-3 text-center transition ${
        over ? 'border-gold bg-gold/10' : 'border-white/25 hover:border-white/50 hover:bg-white/5'
      }`}
    >
      <span className="font-semibold">{label}</span>
      {sub && <span className="text-xs text-white/60">{sub}</span>}
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
    </div>
  )
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  const cls = tone === 'error' ? 'bg-cranberry/25 ring-cranberry/60' : tone === 'warn' ? 'bg-gold/15 ring-gold/50' : 'bg-white/5 ring-white/15'
  return <div className={`rounded-xl px-3 py-2 text-sm ring-1 ${cls}`}>{children}</div>
}

export function fmtTime(s: number) {
  if (!Number.isFinite(s)) return '0:00'
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}
