// Mixes the voice track / clip audio / synthesised BGM into one destination:
// the speakers for preview, or a MediaStream for video export.

import { loadMusic, scheduleMusic, type MusicId } from './music'
import type { AudioFeatures } from './layers'

let ctx: AudioContext | null = null
export function audioContext(): AudioContext {
  if (!ctx) ctx = new AudioContext()
  return ctx
}

// A media element can only ever be wrapped once per AudioContext.
const elSources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>()
function elementSource(el: HTMLMediaElement): MediaElementAudioSourceNode {
  let s = elSources.get(el)
  if (!s) {
    s = audioContext().createMediaElementSource(el)
    elSources.set(el, s)
  }
  return s
}

const decoded = new Map<string, Promise<AudioBuffer | null>>()
/**
 * Decodes a voice recording or a clip's sound track into memory. Mixing a decoded
 * buffer is sample-exact and doesn't depend on a hidden <audio>/<video> element
 * actually playing (browsers may silently pause those). Null if it can't decode.
 */
export function decodeAudio(url: string): Promise<AudioBuffer | null> {
  let p = decoded.get(url)
  if (!p) {
    p = fetch(url)
      .then((r) => r.arrayBuffer())
      .then((b) => audioContext().decodeAudioData(b))
      .then((buf) => (buf.duration > 0.05 ? buf : null))
      .catch(() => null)
    decoded.set(url, p)
  }
  return p
}

export interface MixOptions {
  /** decoded voice / clip sound (preferred) */
  voiceBuffer?: AudioBuffer | null
  /** loop the decoded sound (a looping clip) */
  voiceLoop?: boolean
  /** element whose own audio should be heard, used when there's no decoded buffer */
  voiceEl: HTMLMediaElement | null
  voiceVolume: number
  bgm: { enabled: boolean; volume: number; music?: MusicId }
  destination: AudioNode
  seconds: number
  /** start the voice / clip sound this many seconds in (storyboard) */
  voiceDelay?: number
  /** swell the music from this moment (storyboard sign-off) */
  swellAt?: number | null
}

export interface MixHandle {
  level: () => number
  /** voice frequency bands + syllable onsets (falls back to the music when there is no voice) */
  features: () => AudioFeatures
  stop: () => void
}

export async function startMix(opts: MixOptions): Promise<MixHandle> {
  const ac = audioContext()
  if (ac.state !== 'running') await ac.resume()
  if (opts.bgm.enabled && opts.bgm.music) await loadMusic(opts.bgm.music)
  const master = ac.createGain()
  master.connect(opts.destination)
  const analyser = ac.createAnalyser()
  analyser.fftSize = 1024
  analyser.smoothingTimeConstant = 0.5
  const buf = new Uint8Array(analyser.fftSize)
  const freq = new Uint8Array(analyser.frequencyBinCount)

  let voiceSrc: AudioNode | null = null
  let bufSrc: AudioBufferSourceNode | null = null
  const voiceGain = ac.createGain()
  voiceGain.gain.value = opts.voiceVolume
  const startAt = ac.currentTime + 0.05
  const delay = Math.max(0, opts.voiceDelay ?? 0)
  if (opts.voiceBuffer) {
    bufSrc = ac.createBufferSource()
    bufSrc.buffer = opts.voiceBuffer
    bufSrc.loop = !!opts.voiceLoop
    bufSrc.connect(voiceGain)
    voiceGain.connect(master)
    voiceGain.connect(analyser)
    bufSrc.start(startAt + delay)
    voiceSrc = bufSrc
  } else if (opts.voiceEl) {
    opts.voiceEl.muted = false
    const el = elementSource(opts.voiceEl)
    el.connect(voiceGain)
    voiceSrc = el
    voiceGain.connect(master)
    voiceGain.connect(analyser)
  }

  let stopBgm: (() => void) | null = null
  const bgmGain = ac.createGain()
  if (opts.bgm.enabled && opts.bgm.volume > 0) {
    // duck the music under a voice / clip sound so the voice stays clear
    bgmGain.gain.setValueAtTime(opts.bgm.volume, ac.currentTime)
    if (voiceSrc) bgmGain.gain.setValueAtTime(opts.bgm.volume * 0.55, startAt + delay)
    if (opts.swellAt != null) bgmGain.gain.setTargetAtTime(opts.bgm.volume * 1.4, startAt + opts.swellAt, 0.6)
    bgmGain.connect(master)
    if (!voiceSrc) bgmGain.connect(analyser) // react to the music when there's no voice
    stopBgm = scheduleMusic(opts.bgm.music ?? 'jingle', ac, bgmGain, startAt, opts.seconds)
  }
  // bring the music back up once the voice has finished
  const unduck = () => {
    const swelling = opts.swellAt != null && ac.currentTime >= startAt + opts.swellAt
    bgmGain.gain.cancelScheduledValues(ac.currentTime)
    bgmGain.gain.setTargetAtTime(opts.bgm.volume * (swelling ? 1.4 : 1), ac.currentTime, 0.25)
    if (opts.swellAt != null && !swelling) bgmGain.gain.setTargetAtTime(opts.bgm.volume * 1.4, startAt + opts.swellAt, 0.6)
  }
  if (bufSrc) bufSrc.onended = unduck
  else opts.voiceEl?.addEventListener('ended', unduck)

  let prevMid = 0
  let lastOnset = -1
  const onsets: number[] = []
  const handleLevel = () => {
    analyser.getByteTimeDomainData(buf)
    let sum = 0
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128
      sum += v * v
    }
    return Math.min(1, Math.sqrt(sum / buf.length) * 4)
  }
  return {
    level: () => {
      if (!voiceSrc) return 0
      analyser.getByteTimeDomainData(buf)
      let sum = 0
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128
        sum += v * v
      }
      return Math.min(1, Math.sqrt(sum / buf.length) * 4)
    },
    features: () => {
      analyser.getByteFrequencyData(freq)
      const hz = ac.sampleRate / analyser.fftSize
      const band = (lo: number, hi: number) => {
        const a = Math.max(1, Math.floor(lo / hz))
        const b = Math.min(freq.length - 1, Math.ceil(hi / hz))
        let sum = 0
        for (let i = a; i <= b; i++) sum += freq[i]
        return Math.min(1, (sum / (b - a + 1) / 255) * 1.6)
      }
      const bass = band(60, 250)
      const mid = band(300, 3000)
      const treble = band(4000, 10000)
      const now = ac.currentTime
      // syllable onsets: a sudden rise in the vocal band
      const rise = mid - prevMid
      prevMid = prevMid * 0.6 + mid * 0.4
      if (rise > 0.07 && mid > 0.14 && now - lastOnset > 0.16) {
        lastOnset = now
        onsets.unshift(now)
        onsets.length = Math.min(onsets.length, 8)
      }
      return { level: handleLevel(), bass, mid, treble, onsetAges: onsets.map((o) => now - o) }
    },
    stop: () => {
      opts.voiceEl?.removeEventListener('ended', unduck)
      if (bufSrc) {
        bufSrc.onended = null
        try { bufSrc.stop() } catch { /* not started */ }
      }
      stopBgm?.()
      if (voiceSrc) {
        try { voiceSrc.disconnect() } catch { /* ignore */ }
      }
      for (const n of [voiceGain, bgmGain, master, analyser]) {
        try { n.disconnect() } catch { /* ignore */ }
      }
    },
  }
}
