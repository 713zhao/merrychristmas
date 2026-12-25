// "Play with sound" in the editor: plays clip/voice + BGM through the speakers,
// using the same mixer as export so what you hear is what you get.

import { getState } from '../store'
import { audioContext, decodeAudio, startMix, type MixHandle } from './audioMix'
import { videoDuration } from './exporter'
import { disposeMedia, ensureDuration, subjectElement } from './media'

let handle: MixHandle | null = null
let voiceEl: HTMLAudioElement | null = null
let clipEl: HTMLVideoElement | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let startedAt = 0

export function previewLevel() {
  return handle?.level() ?? 0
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
  const seconds = videoDuration(s, subjDur, voiceDur)
  const soundUrl = s.audioSource === 'clip' ? s.subject?.url : s.audioSource === 'voice' ? s.voice?.url : undefined
  const voiceBuffer = soundUrl ? await decodeAudio(soundUrl) : null
  if (voiceBuffer && voiceEl) {
    disposeMedia(voiceEl)
    voiceEl = null
  }
  const mixEl = voiceBuffer ? null : s.audioSource === 'clip' ? clipEl : voiceEl
  handle = await startMix({
    voiceBuffer,
    voiceLoop: s.audioSource === 'clip',
    voiceEl: mixEl,
    voiceVolume: s.voiceVolume,
    bgm: s.bgm,
    destination: audioContext().destination,
    seconds,
  })
  if (clipEl) {
    if (voiceBuffer) clipEl.muted = true
    clipEl.currentTime = 0
    await clipEl.play().catch(() => {})
  }
  if (voiceEl) {
    voiceEl.currentTime = 0
    await voiceEl.play().catch(() => {})
  }
  startedAt = performance.now()
  getState().set({ previewPlaying: true })
  timer = setTimeout(stopPreview, seconds * 1000)
}

export function stopPreview() {
  clearTimeout(timer)
  handle?.stop()
  handle = null
  if (voiceEl) disposeMedia(voiceEl)
  voiceEl = null
  if (clipEl) clipEl.muted = true
  clipEl = null
  if (getState().previewPlaying) getState().set({ previewPlaying: false })
}
