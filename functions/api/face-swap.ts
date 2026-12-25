// Cloudflare Pages Function: POST /api/face-swap (Google Gemini image editing),
// rate-limited per visitor and per day. Secrets: GOOGLE_API_KEY.
import { storeOf, type Ctx } from './_env'
import { handleFaceSwap } from './_google'
import { withAiQuota } from './_stats'

export const onRequestPost = ({ request, env }: Ctx) =>
  withAiQuota(request, env, storeOf(env), 'ai_face', () => handleFaceSwap(request, env, null))
