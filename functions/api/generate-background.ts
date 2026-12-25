// Cloudflare Pages Function: POST /api/generate-background (Google Gemini image generation),
// rate-limited per visitor and per day. Secrets: GOOGLE_API_KEY.
import { storeOf, type Ctx } from './_env'
import { handleGenerateBackground } from './_google'
import { withAiQuota } from './_stats'

export const onRequestPost = ({ request, env }: Ctx) =>
  withAiQuota(request, env, storeOf(env), 'ai_background', () => handleGenerateBackground(request, env, null))
