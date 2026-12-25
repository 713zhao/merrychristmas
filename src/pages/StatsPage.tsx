import { useEffect, useState } from 'react'
import { fetchStats, type Stats } from '../services/analytics'
import { BarChart, type BarDatum } from '../components/BarChart'
import { ShareBar } from '../components/ShareBar'
import { QrCard } from '../components/QrCard'
import { SiteNav } from '../components/SiteNav'
import { Credit } from '../components/Credit'

function dayLabels(day: string) {
  const d = new Date(`${day}T12:00:00`)
  return {
    label: d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }).replace(/\s/g, '\u00a0'),
    full: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
  }
}

function Tile({ icon, label, value, today, hint }: { icon: string; label: string; value: number; today: number; hint?: string }) {
  return (
    <div className="card p-4" title={hint}>
      <div className="flex items-center gap-2 text-sm text-white/70"><span aria-hidden>{icon}</span>{label}</div>
      <div className="mt-1 text-3xl font-bold tabular-nums text-snow">{value.toLocaleString()}</div>
      <div className="text-xs text-white/60 tabular-nums">+{today.toLocaleString()} today</div>
    </div>
  )
}

export function StatsPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [updated, setUpdated] = useState<Date | null>(null)

  useEffect(() => {
    let alive = true
    const load = () =>
      fetchStats()
        .then((s) => {
          if (!alive) return
          setStats(s)
          setError(null)
          setUpdated(new Date())
        })
        .catch((e) => alive && setError((e as Error).message))
    load()
    const id = setInterval(load, 20_000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])

  const t = stats?.totals
  const d = stats?.today
  const visitors: BarDatum[] = stats?.days.map((x) => ({ ...dayLabels(x.day), value: x.visitors })) ?? []
  const creations: BarDatum[] = stats?.days.map((x) => ({ ...dayLabels(x.day), value: x.creations })) ?? []
  const aiPct = stats ? Math.min(100, (stats.ai.usedToday / stats.ai.limitPerDay) * 100) : 0

  return (
    <div className="relative">
      <SiteNav current="stats" />
      <main className="relative z-10 mx-auto max-w-6xl space-y-6 px-4 pb-16">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-5xl text-snow">Live stats</h1>
            <p className="text-white/70">How much Christmas cheer we've spread. Updates every 20 seconds.</p>
          </div>
          {updated && <p className="text-xs text-white/50">Updated {updated.toLocaleTimeString()} · days in {stats?.timezone}</p>}
        </div>

        {error && !stats && <div className="card p-4 text-sm">📉 {error}</div>}
        {!stats && !error && <div className="card h-40 animate-pulse" />}

        {t && d && stats && (
          <>
            <section aria-label="Online now" className="card flex flex-wrap items-center gap-x-6 gap-y-2 p-5">
              <div className="flex items-center gap-3">
                <span className="relative flex h-4 w-4" aria-hidden>
                  {stats.online > 0 && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />}
                  <span className={`relative inline-flex h-4 w-4 rounded-full ${stats.online > 0 ? 'bg-emerald-400' : 'bg-white/30'}`} />
                </span>
                <span className="text-5xl font-bold tabular-nums text-snow">{stats.online.toLocaleString()}</span>
                <span className="text-lg text-white/85">{stats.online === 1 ? 'person' : 'people'} using it right now</span>
              </div>
              <p className="text-sm text-white/60">
                Browsers with the site open in the last 2 minutes (this page counts too).
                <br />
                <strong className="text-white/80">{d.visitor.toLocaleString()}</strong> {d.visitor === 1 ? 'person' : 'different people'} visited today · refreshing the page does not add visitors.
              </p>
            </section>

            <section aria-label="Totals" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
              <Tile icon="👥" label="Visitors" value={t.visitor} today={d.visitor} hint="Different browsers per day. Refreshing or changing network doesn't add visitors. Someone returning on another day counts again." />
              <Tile icon="👀" label="Page views" value={t.pageview} today={d.pageview} hint="Every page opened, refreshes included." />
              <Tile icon="🖼️" label="Cards made" value={t.picture} today={d.picture} />
              <Tile icon="🎬" label="Videos made" value={t.video} today={d.video} />
              <Tile icon="✨" label="AI images" value={t.ai_face + t.ai_background} today={d.ai_face + d.ai_background} />
              <Tile icon="📤" label="Shares" value={t.share} today={d.share} />
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <div className="card p-4">
                <h2 className="font-semibold">Daily visitors</h2>
                <p className="mb-2 text-xs text-white/60">Unique visitors per day, last 14 days</p>
                <BarChart data={visitors} unit="visitors" />
              </div>
              <div className="card p-4">
                <h2 className="font-semibold">Daily creations</h2>
                <p className="mb-2 text-xs text-white/60">Cards, videos and AI images per day, last 14 days</p>
                <BarChart data={creations} unit="creations" />
              </div>
            </section>

            <section className="card space-y-2 p-4">
              <div className="flex justify-between text-sm">
                <span className="font-semibold">AI budget today</span>
                <span className="tabular-nums text-white/70">{stats.ai.usedToday} of {stats.ai.limitPerDay} used · {stats.ai.limitPerVisitor} per person</span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={stats.ai.usedToday} aria-valuemin={0} aria-valuemax={stats.ai.limitPerDay}>
                <div className="h-full rounded-full bg-gold" style={{ width: `${aiPct}%` }} />
              </div>
            </section>

            <details className="card p-4">
              <summary className="cursor-pointer text-sm font-semibold">Show as table</summary>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm tabular-nums">
                  <thead className="text-white/60">
                    <tr><th className="py-1 pr-4 font-medium">Day</th><th className="py-1 pr-4 font-medium">Visitors</th><th className="py-1 pr-4 font-medium">Page views</th><th className="py-1 font-medium">Creations</th></tr>
                  </thead>
                  <tbody>
                    {[...stats.days].reverse().map((x) => (
                      <tr key={x.day} className="border-t border-white/10">
                        <td className="py-1 pr-4">{dayLabels(x.day).full}</td>
                        <td className="py-1 pr-4">{x.visitors.toLocaleString()}</td>
                        <td className="py-1 pr-4">{x.pageviews.toLocaleString()}</td>
                        <td className="py-1">{x.creations.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}

        <section className="card grid items-center gap-6 p-6 md:grid-cols-[1fr_auto]">
          <div className="space-y-3">
            <h2 className="font-display text-3xl">Help us spread more cheer 🎄</h2>
            <ShareBar compact />
          </div>
          <QrCard />
        </section>
        <Credit />
        <p className="text-center text-xs text-white/50">Privacy: each browser keeps a random anonymous ID (no cookies, no personal data), hashed with the date so visitors are counted once a day and can't be followed across days. A once-a-minute “still here” signal powers the live count. Bots and automated browsers are not counted.</p>
      </main>
    </div>
  )
}
