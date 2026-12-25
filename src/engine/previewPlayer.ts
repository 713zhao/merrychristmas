// "Play with sound" in the editor: plays clip/voice + BGM through the speakers,
// using the same mixer as export so what you hear is what you get.

import { getState } from '../store'
import { audioContext, decodeAudio, startMix, type MixHandle } from './audioMix'
import { planTimeline } from './exporter'
import type { AudioFeatures, Timeline } from './layers'
import { disposeMedia, ensureDuration, subjectElement } from './media'

let handle: MixHandle | null = null
let voiceEl: HTMLAudioElement | null = null
let clipEl: HTMLVideoElement | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let startedAt = 0
let timeline: Timeline | null = null
let timers: ReturnType<typeof setTimeout>[] = []

export function previewLevel() {
  return handle?.level() ?? 0
}
export function previewFeatures(): AudioFeatures | undefined {
  return handle?.features()
}
export function previewTimeline(): Timeline | null {
  return handle ? timeline : null
}
export function previewElapsed() {
  return handle ? (performance.now() - startedAt) / 1000 : 0
}

export async function startPreview() {
  stopPreview()
  const s = getState()
  const el = subjectElement(s.subject)
  clipEl = el instanceof HTMLVideoElement ? el : null
  let subjDur = 0
  if (clipEl) subjDur = (await ensureDuration(clipEl)) || (s.subject?.kind === 'video' ? s.subject.duration : 0)
  let voiceDur = 0
  if (s.audioSource === 'voice' && s.voice) {
    voiceEl = new Audio(s.voice.url)
    voiceDur = (await ensureDuration(voiceEl)) || s.voice.duration
  }
  timeline = planTimeline(s, subjDur, voiceDur)
  const seconds = timeline.duration
  const soundUrl = s.audioSource === 'clip' ? s.subject?.url : s.audioSource === 'voice' ? s.voice?.url : undefined
  const voiceBuffer = soundUrl ? await decodeAudio(soundUrl) : null
  if (voiceBuffer && voiceEl) {
    disposeMedia(voiceEl)
    voiceEl = null
  }
  const mixEl = voiceBuffer ? null : s.audioSource === 'clip' ? clipEl : voiceEl
  handle = await startMix({
    voiceBuffer,
    voiceLoop: s.audioSource === 'clip' && timeline.voiceDelay === 0,
    voiceDelay: timeline.voiceDelay,
    swellAt: timeline.swellAt,
    voiceEl: mixEl,
    voiceVolume: s.voiceVolume,
    bgm: s.bgm,
    destination: audioContext().destination,
    seconds,
  })
  const delayMs = timeline.voiceDelay * 1000
  const begin = (el: HTMLMediaElement) => {
    el.currentTime = 0
    if (!delayMs) return el.play().catch(() => {})
    el.pause()
    timers.push(setTimeout(() => void el.play().catch(() => {}), delayMs))
  }
  if (clipEl) {
    if (voiceBuffer) clipEl.muted = true
    await begin(clipEl)
  }
  if (voiceEl) await begin(voiceEl)
  startedAt = performance.now()
  getState().set({ previewPlaying: true })
  timer = setTimeout(stopPreview, seconds * 1000)
}

export function stopPreview() {
  clearTimeout(timer)
  timers.forEach(clearTimeout)
  timers = []
  if (clipEl?.paused) void clipEl.play().catch(() => {})
  handle?.stop()
  handle = null
  if (voiceEl) disposeMedia(voiceEl)
  voiceEl = null
  if (clipEl) clipEl.muted = true
  clipEl = null
  if (getState().previewPlaying) getState().set({ previewPlaying: false })
}
