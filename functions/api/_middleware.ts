// The iPhone app bundles the web app and serves it from capacitor://localhost, so its calls to
// /api are cross-origin. Allow exactly that origin (the website itself is same-origin and needs nothing).
const APP_ORIGINS = new Set(['capacitor://localhost', 'ionic://localhost'])

const cors = (origin: string) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
})

export const onRequest = async ({ request, next }: { request: Request; next: () => Promise<Response> }) => {
  const origin = request.headers.get('origin') ?? ''
  const allowed = APP_ORIGINS.has(origin)
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: allowed ? 204 : 403, headers: allowed ? cors(origin) : {} })
  }
  const res = await next()
  if (!allowed) return res
  const out = new Response(res.body, res)
  for (const [k, v] of Object.entries(cors(origin))) out.headers.set(k, v)
  return out
}
