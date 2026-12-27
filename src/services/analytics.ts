import { api, isNativeApp } from '../native'

// Fire-and-forget usage tracking (aggregate counts only; see functions/api/_stats.ts).
export type TrackEvent = 'pageview' | 'ping' | 'picture' | 'video' | 'share'

/** Random anonymous ID kept in this browser, so a changing IP (mobile data) isn't a new visitor. */
function anonId(): string | undefined {
  try {
    let id = localStorage.getItem('cgs-anon-id')
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem('cgs-anon-id', id)
    }
    return id
  } catch {
    return undefined // storage blocked: the server falls back to IP + browser
  }
}

export function track(event: TrackEvent) {
  try {
    const body = JSON.stringify({ event, id: anonId() })
    if (!isNativeApp && navigator.sendBeacon?.('/api/track', new Blob([body], { type: 'application/json' }))) return
    void fetch(api('/api/track'), { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true }).catch(() => {})
  } catch {
    /* never let analytics break the app */
  }
}

export interface Stats {
  totals: Record<string, number>
  today: Record<string, number>
  days: { day: string; visitors: number; pageviews: number; creations: number }[]
  ai: { usedToday: number; limitPerDay: number; limitPerVisitor: number }
  timezone: string
  online: number
}

export async function fetchStats(): Promise<Stats> {
  const res = await fetch(api('/api/stats'))
  if (!res.ok) throw new Error(`Stats unavailable (${res.status})`)
  return res.json()
}

/** Heartbeat once a minute while the page is visible, for the "online now" count. */
export function startPresence() {
  let last = Date.now() // the first pageview already counts as a heartbeat
  const beat = () => {
    if (document.visibilityState !== 'visible' || Date.now() - last < 55_000) return
    last = Date.now()
    track('ping')
  }
  setInterval(beat, 60_000)
  document.addEventListener('visibilitychange', beat)
}
