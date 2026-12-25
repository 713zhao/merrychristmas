// GET /api/stats — public, aggregate-only usage numbers for the /stats page.
import { storeOf, type Ctx } from './_env'
import { handleStats } from './_stats'

export const onRequestGet = async ({ env }: Ctx) => {
  const store = storeOf(env)
  if (!store) return new Response(JSON.stringify({ error: 'stats storage not bound' }), { status: 503 })
  return handleStats(env, store)
}
