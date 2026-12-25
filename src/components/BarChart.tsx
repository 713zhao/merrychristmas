import { useEffect, useRef, useState } from 'react'

export interface BarDatum { label: string; full: string; value: number }

const COLOR = '#b8912a' // gold step validated for the dark surface (dataviz validator)
const H = 220
const PAD = { top: 22, right: 8, bottom: 26, left: 36 }

function niceMax(v: number) {
  if (v <= 4) return 4
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  const n = v / p
  return (n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}

const fmt = (v: number) => (v >= 10_000 ? `${Math.round(v / 1000)}K` : v.toLocaleString())

/** Single-series column chart: thin rounded columns, recessive grid, hover tooltip. */
export function BarChart({ data, unit }: { data: BarDatum[]; unit: string }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(600)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const max = niceMax(Math.max(0, ...data.map((d) => d.value)))
  const plotW = w - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom
  const slot = plotW / data.length
  const barW = Math.min(24, slot - 2)
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH
  const ticks = [0, max / 2, max]
  const peak = data.reduce((bi, d, i) => (d.value > data[bi].value ? i : bi), 0)
  const labelEvery = Math.max(1, Math.ceil(50 / slot)) // a "Dec 25" label needs ~50px

  return (
    <div ref={wrap} className="relative w-full">
      <svg width={w} height={H} role="img" aria-label={`Column chart of daily ${unit}`} className="block">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={w - PAD.right} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.12)" strokeWidth={1} />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="rgba(250,247,242,0.6)">{fmt(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = PAD.left + slot * i + slot / 2
          const top = y(d.value)
          const h = PAD.top + plotH - top
          const r = Math.min(4, h, barW / 2)
          const x0 = cx - barW / 2
          const base = PAD.top + plotH
          return (
            <g key={d.full}>
              {d.value > 0 && (
                <path
                  d={`M${x0},${base} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + barW - r} Q${x0 + barW},${top} ${x0 + barW},${top + r} V${base} Z`}
                  fill={COLOR}
                  opacity={hover === null || hover === i ? 1 : 0.45}
                />
              )}
              {i % labelEvery === (data.length - 1) % labelEvery && (
                <text x={cx} y={H - 8} textAnchor="middle" fontSize={11} fill="rgba(250,247,242,0.6)">{d.label}</text>
              )}
              {i === peak && d.value > 0 && hover === null && (
                <text x={cx} y={top - 6} textAnchor="middle" fontSize={12} fontWeight={600} fill="#faf7f2">{fmt(d.value)}</text>
              )}
              {/* hit target: whole column slot, bigger than the mark */}
              <rect
                x={PAD.left + slot * i}
                y={PAD.top}
                width={slot}
                height={plotH}
                fill="transparent"
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onClick={() => setHover(i)}
              />
            </g>
          )
        })}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-pine-900 px-2.5 py-1.5 text-xs shadow-lg ring-1 ring-white/15"
          style={{ left: Math.min(w - 60, Math.max(60, PAD.left + slot * hover + slot / 2)), top: y(data[hover].value) - 8 }}
        >
          <div className="text-white/70">{data[hover].full}</div>
          <div className="font-semibold text-snow">{data[hover].value.toLocaleString()} {unit}</div>
        </div>
      )}
    </div>
  )
}
