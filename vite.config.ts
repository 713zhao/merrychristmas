import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleFaceSwap, handleGenerateBackground, type GoogleEnv, type TokenProvider } from './functions/api/_google'
import { handleStats, handleTrack, memoryStore, withAiQuota, type StatsEnv } from './functions/api/_stats'

/**
 * Serves the same /api/* endpoints as the Cloudflare Pages Functions during
 * `npm run dev` / `npm run preview`, authenticating to Vertex AI with your gcloud
 * Application Default Credentials (or GOOGLE_API_KEY if set). Keys never reach the browser.
 */
function googleAiApi(env: GoogleEnv & StatsEnv): Plugin {
  const store = memoryStore() // local stats reset when the dev server restarts
  let tokenProvider: TokenProvider | null = null
  const getToken: TokenProvider = async () => {
    if (!tokenProvider) {
      const { GoogleAuth } = await import('google-auth-library')
      const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] })
      tokenProvider = async () => {
        const t = await (await auth.getClient()).getAccessToken()
        if (!t.token) throw new Error('Could not get a Google access token. Run: gcloud auth application-default login')
        return t.token
      }
    }
    return tokenProvider()
  }
  type Handler = (request: Request) => Promise<Response>
  const routes: Record<string, { method: string; run: Handler }> = {
    '/api/face-swap': { method: 'POST', run: (r) => withAiQuota(r, env, store, 'ai_face', () => handleFaceSwap(r, env, getToken)) },
    '/api/generate-background': { method: 'POST', run: (r) => withAiQuota(r, env, store, 'ai_background', () => handleGenerateBackground(r, env, getToken)) },
    '/api/track': { method: 'POST', run: (r) => handleTrack(r, env, store) },
    '/api/stats': { method: 'GET', run: () => handleStats(env, store) },
  }
  const middleware: Connect.NextHandleFunction = async (req: IncomingMessage, res: ServerResponse, next) => {
    const path = (req.url ?? '').split('?')[0]
    const route = routes[path]
    if (!route) return next()
    if (req.method !== route.method) {
      res.statusCode = 405
      return res.end()
    }
    try {
      const headers = { ...(req.headers as Record<string, string>), 'cf-connecting-ip': req.socket.remoteAddress ?? 'local' }
      const request = new Request(`http://localhost${req.url}`, {
        method: route.method,
        headers,
        ...(route.method === 'POST' ? { body: Readable.toWeb(req) as ReadableStream, duplex: 'half' } : {}),
      } as RequestInit)
      const started = Date.now()
      const response = await route.run(request)
      if (path !== '/api/track' && path !== '/api/stats') console.log(`[google-ai] ${path} → ${response.status} in ${((Date.now() - started) / 1000).toFixed(1)}s`)
      res.statusCode = response.status
      response.headers.forEach((v, k) => res.setHeader(k, v))
      res.end(Buffer.from(await response.arrayBuffer()))
    } catch (e) {
      console.error('[google-ai]', e)
      res.statusCode = 500
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ error: (e as Error).message }))
    }
  }
  return {
    name: 'google-ai-api',
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '') as GoogleEnv & StatsEnv
  return {
    plugins: [react(), tailwindcss(), googleAiApi(env)],
    server: { host: true },
  }
})
