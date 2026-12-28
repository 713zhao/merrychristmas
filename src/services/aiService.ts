// Pluggable AI adapters. The app is fully functional without these; when the
// env vars below point at a backend (e.g. the Cloudflare Pages Functions in
// /functions, which keep provider API keys server-side) the AI buttons light up.
//
//   VITE_FACE_SWAP_API_URL        POST multipart: image, preset, prompt, target_face?
//                                 -> image bytes, or JSON { image: dataURL | url } / { url }
//   VITE_IMAGE_GEN_API_URL        POST JSON { prompt, aspect } -> same response shape
//   VITE_VIDEO_FACE_SWAP_API_URL  POST multipart: video, preset, target_face? -> { jobId }
//                                 GET  ?id=<jobId> -> { status, progress?, url?, error? }

export type AiFacePreset = 'pixar3d' | 'painted' | 'anime' | 'costume' | 'santa' | 'mrsclaus' | 'elf' | 'reindeer' | 'custom'

export const AI_PRESETS: { id: AiFacePreset; label: string; prompt: string }[] = [
  { id: 'pixar3d', label: '3D Movie Star', prompt: 'a 3D animated movie character portrait of the person, big expressive eyes, soft studio lighting, festive Christmas sweater, highly detailed, cute' },
  { id: 'painted', label: 'Painted anime film', prompt: 'hand-painted 2D animated film still of the person' },
  { id: 'anime', label: 'Anime Chibi', prompt: 'cute anime chibi holiday character of the person, pastel colours, sparkles, clean line art' },
  { id: 'costume', label: 'Festival costume', prompt: 'the person in a festive costume for the occasion' },
  { id: 'santa', label: 'Santa Claus', prompt: 'the person as Santa Claus, red suit with white fur trim, fluffy white beard, rosy cheeks, cozy warm lighting' },
  { id: 'mrsclaus', label: 'Mrs. Claus', prompt: 'the person as Mrs. Claus, red velvet dress with white trim, round gold glasses, warm smile, cozy kitchen' },
  { id: 'elf', label: 'Christmas Elf', prompt: "the person as a Christmas elf, green and red outfit, pointy ears, striped hat with a bell, Santa's workshop" },
  { id: 'reindeer', label: 'Reindeer', prompt: 'the person as a cute reindeer character, antlers, glowing red nose, snowy forest' },
  { id: 'custom', label: 'Swap to my face', prompt: 'swap the face in the image with the provided target face, keep the pose and lighting' },
]

import { api } from '../native'

const env = import.meta.env
/** Relative API paths go to the live site when running inside the iPhone app. */
const endpoint = (v: unknown) => {
  const u = (v as string | undefined)?.trim() || ''
  return u.startsWith('/') ? api(u) : u
}
export const aiConfig = {
  faceSwapUrl: endpoint(env.VITE_FACE_SWAP_API_URL),
  imageGenUrl: endpoint(env.VITE_IMAGE_GEN_API_URL),
  videoFaceSwapUrl: endpoint(env.VITE_VIDEO_FACE_SWAP_API_URL),
}

export const isFaceSwapConfigured = () => !!aiConfig.faceSwapUrl
export const isImageGenConfigured = () => !!aiConfig.imageGenUrl
export const isVideoFaceSwapConfigured = () => !!aiConfig.videoFaceSwapUrl

export class AiNotConfiguredError extends Error {
  constructor(feature: string, envVar: string) {
    super(`${feature} is not configured. Set ${envVar} in your .env file (see .env.example).`)
    this.name = 'AiNotConfiguredError'
  }
}

/** Accepts raw image bytes or JSON {image|url|output} and normalises to a Blob. */
async function toImageBlob(res: Response): Promise<Blob> {
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`
    try {
      const j = await res.json()
      msg = j.error || j.message || msg
    } catch { /* not JSON */ }
    throw new Error(`AI request failed: ${msg}`)
  }
  const type = res.headers.get('content-type') || ''
  if (type.startsWith('image/')) return res.blob()
  const j = await res.json()
  const out = j.image ?? j.url ?? (Array.isArray(j.output) ? j.output[0] : j.output)
  if (typeof out !== 'string') throw new Error('AI response did not contain an image')
  const r = await fetch(out)
  if (!r.ok) throw new Error('Could not download the AI result')
  return r.blob()
}

const CONSENT_KEY = 'gc-ai-photo-consent-v1'

/**
 * Ask once before a photo leaves the device for the AI (App Store guideline 5.1.2(i): name the third party
 * and get permission). Throws an AbortError when declined, which the callers treat as "cancelled".
 */
export function ensureAiConsent() {
  try {
    if (localStorage.getItem(CONSENT_KEY) === 'yes') return
  } catch { /* storage blocked: ask every time */ }
  const ok = window.confirm(
    'AI magic uses Google Gemini.\n\nTo create your AI portrait, this photo is sent to Google Gemini (Google Cloud Vertex AI) for processing. ' +
      'We don’t keep it: the picture comes straight back to you. Google processes it under its Cloud terms and does not use it to train its models.\n\nSend the photo?',
  )
  if (!ok) throw new DOMException('AI photo sharing declined', 'AbortError')
  try {
    localStorage.setItem(CONSENT_KEY, 'yes')
  } catch { /* fine */ }
}

export async function transformFaceImage(
  image: Blob,
  preset: AiFacePreset,
  opts: { targetFace?: Blob | null; signal?: AbortSignal; festival?: string } = {},
): Promise<Blob> {
  ensureAiConsent()
  if (!aiConfig.faceSwapUrl) throw new AiNotConfiguredError('AI face transform', 'VITE_FACE_SWAP_API_URL')
  const form = new FormData()
  form.append('image', image, 'selfie.png')
  form.append('preset', preset)
  form.append('prompt', AI_PRESETS.find((p) => p.id === preset)?.prompt ?? '')
  if (opts.festival) form.append('festival', opts.festival)
  if (opts.targetFace) form.append('target_face', opts.targetFace, 'target.png')
  const res = await fetch(aiConfig.faceSwapUrl, { method: 'POST', body: form, signal: opts.signal })
  return toImageBlob(res)
}

export async function generateBackground(
  prompt: string,
  opts: { aspect?: string; signal?: AbortSignal; festival?: string; festivalName?: string } = {},
): Promise<Blob> {
  if (!aiConfig.imageGenUrl) throw new AiNotConfiguredError('AI background generation', 'VITE_IMAGE_GEN_API_URL')
  const res = await fetch(aiConfig.imageGenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      prompt: `${prompt}. Festive ${opts.festivalName ?? 'Christmas'} background scene, no people, high detail, wide establishing shot`,
      aspect: opts.aspect ?? '4:5',
      festival: opts.festival,
    }),
    signal: opts.signal,
  })
  return toImageBlob(res)
}

export interface VideoJobStatus {
  status: 'queued' | 'processing' | 'succeeded' | 'failed'
  progress?: number
  url?: string
  error?: string
}

/** Async server-side video face swap with polling. Calls onProgress until done. */
export async function videoFaceSwap(
  video: Blob,
  preset: AiFacePreset,
  opts: { targetFace?: Blob | null; signal?: AbortSignal; onProgress?: (s: VideoJobStatus) => void } = {},
): Promise<Blob> {
  ensureAiConsent()
  const base = aiConfig.videoFaceSwapUrl
  if (!base) throw new AiNotConfiguredError('AI video face swap', 'VITE_VIDEO_FACE_SWAP_API_URL')
  const form = new FormData()
  form.append('video', video, 'clip.webm')
  form.append('preset', preset)
  if (opts.targetFace) form.append('target_face', opts.targetFace, 'target.png')
  const start = await fetch(base, { method: 'POST', body: form, signal: opts.signal })
  if (!start.ok) throw new Error(`AI video job failed to start (${start.status})`)
  const { jobId } = (await start.json()) as { jobId: string }
  for (;;) {
    await new Promise((r) => setTimeout(r, 3000))
    if (opts.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    const sep = base.includes('?') ? '&' : '?'
    const res = await fetch(`${base}${sep}id=${encodeURIComponent(jobId)}`, { signal: opts.signal })
    const st = (await res.json()) as VideoJobStatus
    opts.onProgress?.(st)
    if (st.status === 'succeeded' && st.url) {
      const r = await fetch(st.url)
      return r.blob()
    }
    if (st.status === 'failed') throw new Error(st.error || 'AI video job failed')
  }
}
