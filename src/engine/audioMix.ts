// Mixes the voice track / clip audio / synthesised BGM into one destination:
// the speakers for preview, or a MediaStream for video export.

import { scheduleJingle } from './jingle'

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
  bgm: { enabled: boolean; volume: number }
  destination: AudioNode
  seconds: number
}

export interface MixHandle {
  level: () => number
  stop: () => void
}

export async function startMix(opts: MixOptions): Promise<MixHandle> {
  const ac = audioContext()
  if (ac.state !== 'running') await ac.resume()
  const master = ac.createGain()
  master.connect(opts.destination)
  const analyser = ac.createAnalyser()
  analyser.fftSize = 512
  const buf = new Uint8Array(analyser.fftSize)

  let voiceSrc: AudioNode | null = null
  let bufSrc: AudioBufferSourceNode | null = null
  const voiceGain = ac.createGain()
  voiceGain.gain.value = opts.voiceVolume
  const startAt = ac.currentTime + 0.05
  if (opts.voiceBuffer) {
    bufSrc = ac.createBufferSource()
    bufSrc.buffer = opts.voiceBuffer
    bufSrc.loop = !!opts.voiceLoop
    bufSrc.connect(voiceGain)
    voiceGain.connect(master)
    voiceGain.connect(analyser)
    bufSrc.start(startAt)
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
    bgmGain.gain.value = opts.bgm.volume * (voiceSrc ? 0.55 : 1)
    bgmGain.connect(master)
    stopBgm = scheduleJingle(ac, bgmGain, startAt, opts.seconds)
  }
  // bring the music back up once the voice has finished
  const unduck = () => bgmGain.gain.setTargetAtTime(opts.bgm.volume, ac.currentTime, 0.25)
  if (bufSrc) bufSrc.onended = unduck
  else opts.voiceEl?.addEventListener('ended', unduck)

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
