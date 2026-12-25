// POST /api/track { event } — counts page views, daily unique visitors, creations and shares.
import { storeOf, type Ctx } from './_env'
import { handleTrack } from './_stats'

export const onRequestPost = async ({ request, env }: Ctx) => {
  const store = storeOf(env)
  if (!store) return new Response(JSON.stringify({ ok: false, error: 'stats storage not bound' }), { status: 503 })
  return handleTrack(request, env, store)
}
