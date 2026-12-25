// Privacy-friendly usage statistics + AI quota, shared by the Cloudflare Pages
// Functions (Cloudflare D1 storage) and the local Vite dev server (in-memory).
//
// No cookies and no raw IPs are stored. A visitor is a salted SHA-256 of the
// day plus a random anonymous ID the browser keeps (falling back to IP + user
// agent), so the same browser counts once per day even when its IP changes
// (phones on mobile data), and can't be tracked across days. Bots and automated
// browsers are not counted. The AI quota stays keyed on IP + user agent.

export interface StatsEnv {
  STATS_SALT?: string
  STATS_TZ?: string
  AI_LIMIT_PER_VISITOR?: string
  AI_LIMIT_PER_DAY?: string
}

export interface StatsStore {
  incr(day: string, event: string, by?: number): Promise<void>
  /** true if this visitor had not been seen today */
  addVisitor(day: string, visitor: string): Promise<boolean>
  aiUsage(day: string, visitor: string): Promise<number>
  addAiUsage(day: string, visitor: string, by: number): Promise<void>
  dailyCounts(fromDay: string): Promise<{ day: string; event: string; count: number }[]>
  totals(): Promise<{ event: string; count: number }[]>
  /** record a heartbeat (ms timestamp) for "online now" */
  ping(visitor: string, now: number): Promise<void>
  /** visitors with a heartbeat at or after `since` (ms) */
  online(since: number): Promise<number>
}

/** A page sends a heartbeat every minute while visible; "online" = seen in the last 2 minutes. */
export const ONLINE_WINDOW_MS = 2 * 60_000

/** Events the browser may report. AI events are only counted server-side. */
export const CLIENT_EVENTS = new Set(['picture', 'video', 'share'])
export const ALL_EVENTS = ['visitor', 'pageview', 'picture', 'video', 'ai_face', 'ai_background', 'share'] as const

export function today(env: StatsEnv, offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000)
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: env.STATS_TZ || 'Asia/Singapore' }).format(d)
}

const BOT_UA = /bot|crawl|spider|slurp|headless|playwright|puppeteer|selenium|lighthouse|preview|facebookexternalhit|whatsapp|telegram|curl|wget|python|node-fetch|axios|go-http|^$/i

/** true for crawlers, link-preview fetchers and automated/test browsers */
export function isBot(request: Request): boolean {
  return BOT_UA.test(request.headers.get('user-agent') || '')
}

const CLIENT_ID = /^[A-Za-z0-9-]{16,64}$/

export async function visitorId(request: Request, env: StatsEnv, day: string, clientId?: unknown): Promise<string> {
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown'
  const ua = request.headers.get('user-agent') || ''
  const who = typeof clientId === 'string' && CLIENT_ID.test(clientId) ? `id:${clientId}` : `${ip}|${ua}`
  const data = new TextEncoder().encode(`${env.STATS_SALT || 'christmas-gift-studio'}|${day}|${who}`)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return Array.from(hash.slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('')
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extra } })

// ---------------------------------------------------------------- handlers

/** POST { event: 'pageview' | 'ping' | 'picture' | 'video' | 'share', id?: anonymous browser id } */
export async function handleTrack(request: Request, env: StatsEnv, store: StatsStore): Promise<Response> {
  try {
    const { event, id: clientId } = (await request.json()) as { event?: string; id?: unknown }
    if (!event || !(event === 'pageview' || event === 'ping' || CLIENT_EVENTS.has(event))) return json({ error: 'unknown event' }, 400)
    if (isBot(request)) return json({ ok: true, counted: false })
    const day = today(env)
    if (event === 'pageview' || event === 'ping') {
      const id = await visitorId(request, env, day, clientId)
      await store.ping(id, Date.now())
      if (event === 'pageview') {
        await store.incr(day, 'pageview')
        if (await store.addVisitor(day, id)) await store.incr(day, 'visitor')
      }
    } else {
      await store.incr(day, event)
    }
    return json({ ok: true })
  } catch {
    return json({ error: 'bad request' }, 400)
  }
}

export interface StatsResponse {
  totals: Record<string, number>
  today: Record<string, number>
  days: { day: string; visitors: number; pageviews: number; creations: number }[]
  ai: { usedToday: number; limitPerDay: number; limitPerVisitor: number }
  timezone: string
  /** people with the site open right now (heartbeat in the last 2 minutes) */
  online: number
}

export async function handleStats(env: StatsEnv, store: StatsStore): Promise<Response> {
  const DAYS = 14
  const from = today(env, -(DAYS - 1))
  const rows = await store.dailyCounts(from)
  const totals: Record<string, number> = Object.fromEntries(ALL_EVENTS.map((e) => [e, 0]))
  for (const r of await store.totals()) totals[r.event] = r.count
  const byDay = new Map<string, Record<string, number>>()
  for (const r of rows) {
    const m = byDay.get(r.day) ?? {}
    m[r.event] = r.count
    byDay.set(r.day, m)
  }
  const days = Array.from({ length: DAYS }, (_, i) => {
    const day = today(env, -(DAYS - 1 - i))
    const m = byDay.get(day) ?? {}
    return {
      day,
      visitors: m.visitor ?? 0,
      pageviews: m.pageview ?? 0,
      creations: (m.picture ?? 0) + (m.video ?? 0) + (m.ai_face ?? 0) + (m.ai_background ?? 0),
    }
  })
  const t = byDay.get(today(env)) ?? {}
  const body: StatsResponse = {
    totals,
    today: Object.fromEntries(ALL_EVENTS.map((e) => [e, t[e] ?? 0])),
    days,
    ai: { usedToday: (t.ai_face ?? 0) + (t.ai_background ?? 0), ...limits(env) },
    timezone: env.STATS_TZ || 'Asia/Singapore',
    online: await store.online(Date.now() - ONLINE_WINDOW_MS),
  }
  return json(body, 200, { 'cache-control': 'public, max-age=10' })
}

// ---------------------------------------------------------------- AI quota

function limits(env: StatsEnv) {
  return {
    limitPerVisitor: Number(env.AI_LIMIT_PER_VISITOR) || 10,
    limitPerDay: Number(env.AI_LIMIT_PER_DAY) || 300,
  }
}

/**
 * Wraps an AI handler: refuses when the visitor or the whole site is over its daily
 * limit, reserves one unit up front (so parallel requests can't overshoot), refunds it
 * if the AI call fails, and counts successful generations.
 */
export async function withAiQuota(
  request: Request,
  env: StatsEnv,
  store: StatsStore | null,
  event: 'ai_face' | 'ai_background',
  run: () => Promise<Response>,
): Promise<Response> {
  if (!store) return run()
  const day = today(env)
  const visitor = await visitorId(request, env, day)
  const { limitPerVisitor, limitPerDay } = limits(env)
  const counts = await store.dailyCounts(day)
  const siteUsed = counts.filter((r) => r.event === 'ai_face' || r.event === 'ai_background').reduce((a, r) => a + r.count, 0)
  if (siteUsed >= limitPerDay) {
    return json({ error: "Today's free AI magic has all been used up. Please try again tomorrow, or use the instant filters (always free)." }, 429)
  }
  const mine = await store.aiUsage(day, visitor)
  if (mine >= limitPerVisitor) {
    return json({ error: `You've used your ${limitPerVisitor} AI creations for today. The instant filters are still free and unlimited!` }, 429)
  }
  await store.addAiUsage(day, visitor, 1)
  const res = await run()
  if (res.ok) {
    await store.incr(day, event)
    const h = new Headers(res.headers)
    h.set('x-ai-remaining', String(Math.max(0, limitPerVisitor - mine - 1)))
    return new Response(res.body, { status: res.status, headers: h })
  }
  await store.addAiUsage(day, visitor, -1)
  return res
}

// ---------------------------------------------------------------- stores

/** Minimal shape of the Cloudflare D1 binding we use. */
export interface D1Like {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      run(): Promise<{ meta: { changes?: number } }>
      all<T>(): Promise<{ results: T[] }>
      first<T>(): Promise<T | null>
    }
    all<T>(): Promise<{ results: T[] }>
  }
}

export function d1Store(db: D1Like): StatsStore {
  return {
    async incr(day, event, by = 1) {
      await db
        .prepare('INSERT INTO daily_counts (day, event, count) VALUES (?1, ?2, ?3) ON CONFLICT(day, event) DO UPDATE SET count = count + excluded.count')
        .bind(day, event, by)
        .run()
    },
    async addVisitor(day, visitor) {
      const r = await db.prepare('INSERT OR IGNORE INTO daily_visitors (day, visitor) VALUES (?1, ?2)').bind(day, visitor).run()
      return (r.meta.changes ?? 0) > 0
    },
    async aiUsage(day, visitor) {
      const r = await db.prepare('SELECT count FROM ai_usage WHERE day = ?1 AND visitor = ?2').bind(day, visitor).first<{ count: number }>()
      return r?.count ?? 0
    },
    async addAiUsage(day, visitor, by) {
      await db
        .prepare('INSERT INTO ai_usage (day, visitor, count) VALUES (?1, ?2, ?3) ON CONFLICT(day, visitor) DO UPDATE SET count = MAX(0, count + excluded.count)')
        .bind(day, visitor, by)
        .run()
    },
    async dailyCounts(fromDay) {
      const r = await db.prepare('SELECT day, event, count FROM daily_counts WHERE day >= ?1').bind(fromDay).all<{ day: string; event: string; count: number }>()
      return r.results
    },
    async totals() {
      const r = await db.prepare('SELECT event, SUM(count) AS count FROM daily_counts GROUP BY event').all<{ event: string; count: number }>()
      return r.results
    },
    async ping(visitor, now) {
      await db
        .prepare('INSERT INTO presence (visitor, last_seen) VALUES (?1, ?2) ON CONFLICT(visitor) DO UPDATE SET last_seen = excluded.last_seen')
        .bind(visitor, now)
        .run()
      // prune now and then so the table stays tiny
      if (Math.random() < 0.05) await db.prepare('DELETE FROM presence WHERE last_seen < ?1').bind(now - 3_600_000).run()
    },
    async online(since) {
      const r = await db.prepare('SELECT COUNT(*) AS n FROM presence WHERE last_seen >= ?1').bind(since).first<{ n: number }>()
      return r?.n ?? 0
    },
  }
}

/** In-memory store for local development (resets when the dev server restarts). */
export function memoryStore(): StatsStore {
  const counts = new Map<string, number>()
  const visitors = new Set<string>()
  const ai = new Map<string, number>()
  const seen = new Map<string, number>()
  return {
    async ping(visitor, now) {
      seen.set(visitor, now)
    },
    async online(since) {
      let n = 0
      for (const t of seen.values()) if (t >= since) n++
      return n
    },
    async incr(day, event, by = 1) {
      counts.set(`${day}|${event}`, (counts.get(`${day}|${event}`) ?? 0) + by)
    },
    async addVisitor(day, visitor) {
      const k = `${day}|${visitor}`
      if (visitors.has(k)) return false
      visitors.add(k)
      return true
    },
    async aiUsage(day, visitor) {
      return ai.get(`${day}|${visitor}`) ?? 0
    },
    async addAiUsage(day, visitor, by) {
      const k = `${day}|${visitor}`
      ai.set(k, Math.max(0, (ai.get(k) ?? 0) + by))
    },
    async dailyCounts(fromDay) {
      return [...counts].map(([k, count]) => {
        const [day, event] = k.split('|')
        return { day, event, count }
      }).filter((r) => r.day >= fromDay)
    },
    async totals() {
      const t = new Map<string, number>()
      for (const [k, c] of counts) {
        const event = k.split('|')[1]
        t.set(event, (t.get(event) ?? 0) + c)
      }
      return [...t].map(([event, count]) => ({ event, count }))
    },
  }
}
