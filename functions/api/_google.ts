// Shared Google Gemini image backend, used by both the local Vite dev server
// (vite.config.ts) and the Cloudflare Pages Functions in this folder.
//
// Ways to authenticate (server-side only, never in the browser):
//   • Vertex AI, local dev: your gcloud Application Default Credentials.
//     Env: GOOGLE_CLOUD_PROJECT, GOOGLE_CLOUD_LOCATION (default "global").
//   • Vertex AI, Cloudflare: GOOGLE_SERVICE_ACCOUNT_JSON (a service-account key).
//   • Gemini API key (AI Studio billing): GOOGLE_API_KEY.
// Model: GOOGLE_IMAGE_MODEL (default "gemini-2.5-flash-image").

import { lookOf } from './_festivals'

export interface GoogleEnv {
  GOOGLE_API_KEY?: string
  /** Service-account key JSON (Vertex AI on Cloudflare); needs role "Vertex AI User" */
  GOOGLE_SERVICE_ACCOUNT_JSON?: string
  GOOGLE_CLOUD_PROJECT?: string
  GOOGLE_CLOUD_LOCATION?: string
  GOOGLE_IMAGE_MODEL?: string
}

export interface ImageData { mime: string; b64: string }

/** Supplies an OAuth access token for Vertex AI (Node only). */
export type TokenProvider = () => Promise<string>

const DEFAULT_MODEL = 'gemini-2.5-flash-image'

// ---------------------------------------------------------------- service-account OAuth (WebCrypto, works in Workers)

interface ServiceAccount { client_email: string; private_key: string; project_id: string; token_uri?: string }
let cachedToken: { token: string; exp: number; email: string } | null = null

const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function serviceAccountToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  if (cachedToken && cachedToken.email === sa.client_email && cachedToken.exp - 120 > now) return cachedToken.token
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token'
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: tokenUri, iat: now, exp: now + 3600 }))
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`))
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${header}.${claims}.${b64url(sig)}`,
  })
  const data = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string }
  if (!data.access_token) throw new HttpError(502, `Google auth failed: ${data.error_description ?? res.status}`)
  cachedToken = { token: data.access_token, exp: now + (data.expires_in ?? 3600), email: sa.client_email }
  return data.access_token
}

// Server-side prompts keyed by preset, so the client can't turn this into a
// general-purpose image proxy.
const KEEP = 'Keep the person clearly recognisable (same facial features, skin tone and expression), keep the same pose, framing and camera angle, and show the full head and shoulders. Family-friendly.'
/** Prompt for a preset, worded for the festival (see _festivals.ts). */
export function facePrompt(preset: string, festival: unknown): string | null {
  const f = lookOf(festival)
  const prompts: Record<string, string> = {
    pixar3d: `Re-create the person in this photo as the star of a big-budget 3D animated ${f.movie} movie: a charming stylised 3D character with big expressive eyes, soft skin shading, ${f.outfit} and a warm, joyful smile. Cinematic warm key light with a soft golden rim light. Plain, softly blurred background with ${f.backdrop} (no objects behind the person, so they can be cut out). No text. ${KEEP}`,
    painted: `Redraw the person in this photo as a character in a hand-painted 2D animated feature film: soft hand-drawn line art, warm gouache and watercolour textures, gentle natural light, rosy cheeks and expressive eyes, ${f.outfit}. Painted, softly lit background with ${f.backdrop} (plain enough that the person can be cut out). Classic hand-drawn animation look, not 3D, no text. ${KEEP}`,
    anime: `Redraw the person in this photo as a cute anime ${f.movie} character with clean line art, pastel colours, ${f.accessory} and soft sparkles. ${KEEP}`,
    costume: `Dress the person in this photo as ${f.costume}. Festive, joyful lighting. No text. ${KEEP}`,
    santa: `Dress the person in this photo as Santa Claus: red suit with white fur trim, Santa hat and a big fluffy white beard, rosy cheeks, warm festive lighting. ${KEEP}`,
    mrsclaus: `Dress the person in this photo as Mrs. Claus: red velvet outfit with white fur trim, round gold glasses and a warm festive look. ${KEEP}`,
    elf: `Turn the person in this photo into a Christmas elf: green and red outfit, pointy elf ears, striped hat with a little golden bell. ${KEEP}`,
    reindeer: `Give the person in this photo a playful reindeer costume: soft brown antlers headband, reindeer ears and a glowing red nose. ${KEEP}`,
    custom: 'Edit the first image so the person has the face of the person in the second image. Keep the body, clothing, pose, lighting, framing and background of the first image. Blend the face naturally. Family-friendly.',
  }
  return prompts[preset] ?? null
}

const ASPECTS = new Set(['1:1', '4:5', '9:16', '3:4', '2:3', '16:9'])

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export async function geminiImage(
  env: GoogleEnv,
  getToken: TokenProvider | null,
  prompt: string,
  images: ImageData[],
  aspect?: string,
): Promise<ImageData> {
  const model = env.GOOGLE_IMAGE_MODEL || DEFAULT_MODEL
  let url: string
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  const sa = env.GOOGLE_SERVICE_ACCOUNT_JSON ? (JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON) as ServiceAccount) : null
  const project = env.GOOGLE_CLOUD_PROJECT || sa?.project_id
  const tokenFn = getToken ?? (sa ? () => serviceAccountToken(sa) : null)
  if (project && tokenFn) {
    const loc = env.GOOGLE_CLOUD_LOCATION || 'global'
    const host = loc === 'global' ? 'aiplatform.googleapis.com' : `${loc}-aiplatform.googleapis.com`
    url = `https://${host}/v1/projects/${project}/locations/${loc}/publishers/google/models/${model}:generateContent`
    headers.authorization = `Bearer ${await tokenFn()}`
    headers['x-goog-user-project'] = project
  } else if (env.GOOGLE_API_KEY) {
    url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
    headers['x-goog-api-key'] = env.GOOGLE_API_KEY
  } else {
    throw new HttpError(501, 'Google AI is not configured: set GOOGLE_API_KEY, or GOOGLE_CLOUD_PROJECT with gcloud credentials.')
  }

  const body = {
    contents: [
      {
        role: 'user',
        parts: [...images.map((i) => ({ inlineData: { mimeType: i.mime, data: i.b64 } })), { text: prompt }],
      },
    ],
    generationConfig: {
      responseModalities: ['IMAGE'],
      ...(aspect && ASPECTS.has(aspect) ? { imageConfig: { aspectRatio: aspect } } : {}),
    },
  }
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
  const data = (await res.json()) as {
    error?: { message?: string }
    promptFeedback?: { blockReason?: string }
    candidates?: { finishReason?: string; content?: { parts?: { inlineData?: { mimeType: string; data: string }; text?: string }[] } }[]
  }
  if (!res.ok) {
    console.error('[google-ai]', res.status, data.error?.message)
    // billing / quota / permission problems are ours, not the visitor's: don't leak details
    if ([401, 402, 403, 429].includes(res.status)) {
      throw new HttpError(503, 'AI magic is taking a short break. Please try again later. The instant filters still work!')
    }
    throw new HttpError(502, data.error?.message || `Google AI error ${res.status}`)
  }
  const cand = data.candidates?.[0]
  const img = cand?.content?.parts?.find((p) => p.inlineData)?.inlineData
  if (!img) {
    const why = data.promptFeedback?.blockReason || cand?.finishReason || cand?.content?.parts?.find((p) => p.text)?.text
    throw new HttpError(422, `The AI did not return an image${why ? ` (${String(why).slice(0, 160)})` : ''}. Try another photo or style.`)
  }
  return { mime: img.mimeType, b64: img.data }
}

// ---------------------------------------------------------------- request handlers

const MAX_BYTES = 8 * 1024 * 1024

async function fileToImage(f: File): Promise<ImageData> {
  if (f.size > MAX_BYTES) throw new HttpError(413, 'Image too large (max 8 MB)')
  const buf = new Uint8Array(await f.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { mime: f.type || 'image/jpeg', b64: btoa(bin) }
}

function imageResponse(img: ImageData): Response {
  const bytes = Uint8Array.from(atob(img.b64), (c) => c.charCodeAt(0))
  return new Response(bytes, { headers: { 'content-type': img.mime, 'cache-control': 'no-store' } })
}

function errorResponse(e: unknown): Response {
  const status = e instanceof HttpError ? e.status : 500
  const message = e instanceof Error ? e.message : 'Unexpected error'
  return new Response(JSON.stringify({ error: message }), { status, headers: { 'content-type': 'application/json' } })
}

/** POST multipart: image, preset, target_face? → image bytes */
export async function handleFaceSwap(request: Request, env: GoogleEnv, getToken: TokenProvider | null): Promise<Response> {
  try {
    const form = await request.formData()
    const image = form.get('image')
    if (!(image instanceof File)) throw new HttpError(400, 'image is required')
    const preset = String(form.get('preset') ?? 'pixar3d')
    const prompt = facePrompt(preset, form.get('festival'))
    if (!prompt) throw new HttpError(400, `Unknown preset "${preset}"`)
    const images = [await fileToImage(image)]
    const target = form.get('target_face')
    if (preset === 'custom') {
      if (!(target instanceof File)) throw new HttpError(400, 'target_face is required for face swap')
      images.push(await fileToImage(target))
    }
    return imageResponse(await geminiImage(env, getToken, prompt, images))
  } catch (e) {
    return errorResponse(e)
  }
}

/** POST JSON { prompt, aspect } → image bytes */
export async function handleGenerateBackground(request: Request, env: GoogleEnv, getToken: TokenProvider | null): Promise<Response> {
  try {
    const { prompt, aspect, festival } = (await request.json()) as { prompt?: string; aspect?: string; festival?: string }
    if (!prompt || prompt.length > 600) throw new HttpError(400, 'A prompt (max 600 characters) is required')
    const full = `${prompt}\n\nCreate this as a festive, full-bleed ${lookOf(festival).scene} scene to be used as a photo background: rich detail, warm lighting, no people, no text or lettering. Do NOT draw frames, borders, wreaths around empty space, cards or blank placeholders; the centre should simply continue the scene naturally (a person will be added on top later).`
    return imageResponse(await geminiImage(env, getToken, full, [], aspect))
  } catch (e) {
    return errorResponse(e)
  }
}
