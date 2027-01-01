// Festival background music, synthesised live with WebAudio (no audio files,
// no licences): public-domain tunes (Jingle Bells, Auld Lang Syne, Happy Birthday)
// and a few original melodies written for this app. The "magical" scores are
// recorded tracks made for this app with Google's Lyria music model (public/music).

import { scheduleJingle } from './jingle'

export type MusicId = 'jingle' | 'auld' | 'cny' | 'celebration' | 'musicbox' | 'birthday' | 'spooky' | 'magic' | 'space' | 'sparkle'

export const MUSIC_LABEL: Record<MusicId, string> = {
  jingle: '🔔 Jingle Bells',
  auld: '🥂 Auld Lang Syne',
  cny: '🥁 Lunar New Year drums',
  celebration: '🎵 Happy celebration',
  musicbox: '🎶 Music box',
  birthday: '🎂 Happy Birthday',
  spooky: '👻 Spooky tune',
  magic: '✨ Magical wonder',
  space: '🌌 Starlight wonder',
  sparkle: '🎆 Sparkling celebration',
}

// ------------------------------------------------------------- recorded scores

const FILES: Partial<Record<MusicId, string>> = {
  magic: `${import.meta.env.BASE_URL}music/magic.m4a`,
  space: `${import.meta.env.BASE_URL}music/space.m4a`,
  sparkle: `${import.meta.env.BASE_URL}music/sparkle.m4a`,
}
const scores = new Map<MusicId, Promise<AudioBuffer | null>>()
let decoder: BaseAudioContext | null = null

/** Fetches and decodes a recorded score (no-op for synthesised tunes). Call before scheduleMusic. */
export function loadMusic(id: MusicId): Promise<AudioBuffer | null> {
  const url = FILES[id]
  if (!url) return Promise.resolve(null)
  let p = scores.get(id)
  if (!p) {
    decoder ??= new OfflineAudioContext(2, 1, 48000)
    const ac = decoder
    p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
      .then((b) => ac.decodeAudioData(b))
      .then((buf) => (loaded.set(id, buf), buf))
      .catch(() => {
        scores.delete(id) // try again next time
        return null
      })
    scores.set(id, p)
  }
  return p
}
const loaded = new Map<MusicId, AudioBuffer>()
function scheduleScore(buf: AudioBuffer, ctx: BaseAudioContext, out: AudioNode, start: number, seconds: number): () => void {
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.loop = seconds > buf.duration - 0.2
  const g = ctx.createGain()
  g.gain.setValueAtTime(1.35, start)
  src.connect(g)
  g.connect(out)
  src.start(start)
  src.stop(start + seconds + 0.5)
  return () => {
    try { src.stop() } catch { /* already stopped */ }
    src.disconnect()
    g.disconnect()
  }
}

type Note = [number, number] // [midi, quarters]; 0 = rest
interface Track {
  q: number // seconds per quarter
  melody: Note[]
  /** bass root per bar */
  bass: number[]
  beatsPerBar: number
  /** quarters before the first bar line (pickup) */
  pickup?: number
  lead: 'bell' | 'pluck' | 'celesta' | 'organ'
  perc?: 'clap' | 'lion' | 'none'
}

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12)

const TRACKS: Record<Exclude<MusicId, 'jingle' | 'magic' | 'space' | 'sparkle'>, Track> = {
  // Auld Lang Syne (traditional, public domain)
  auld: {
    q: 0.43,
    beatsPerBar: 4,
    pickup: 1,
    lead: 'celesta',
    melody: [
      [67, 1],
      [72, 1.5], [72, 0.5], [72, 1], [76, 1],
      [74, 1.5], [72, 0.5], [74, 1], [76, 1],
      [72, 1.5], [72, 0.5], [76, 1], [79, 1],
      [81, 3], [81, 1],
      [79, 1.5], [76, 0.5], [76, 1], [72, 1],
      [74, 1.5], [72, 0.5], [74, 1], [76, 1],
      [72, 1.5], [69, 0.5], [69, 1], [67, 1],
      [72, 3],
    ],
    bass: [48, 43, 48, 41, 48, 43, 41, 48],
  },
  // original: pentatonic lion-dance tune with drum, cymbal and gong
  cny: {
    q: 0.27,
    beatsPerBar: 4,
    lead: 'pluck',
    perc: 'lion',
    melody: [
      [76, 0.5], [79, 0.5], [81, 1], [79, 0.5], [76, 0.5], [74, 1],
      [72, 0.5], [74, 0.5], [76, 0.5], [79, 0.5], [76, 2],
      [81, 0.5], [84, 0.5], [81, 0.5], [79, 0.5], [76, 1], [79, 1],
      [74, 0.5], [76, 0.5], [74, 0.5], [72, 0.5], [69, 2],
      [72, 1], [74, 0.5], [76, 0.5], [79, 1], [76, 0.5], [79, 0.5],
      [81, 1], [79, 0.5], [81, 0.5], [84, 2],
      [81, 0.5], [79, 0.5], [76, 0.5], [74, 0.5], [76, 0.5], [79, 0.5], [74, 1],
      [72, 1], [69, 0.5], [72, 0.5], [72, 2],
    ],
    bass: [48, 48, 45, 45, 48, 41, 43, 48],
  },
  // original: bright, bouncy party tune
  celebration: {
    q: 0.28,
    beatsPerBar: 4,
    lead: 'bell',
    perc: 'clap',
    melody: [
      [72, 0.5], [76, 0.5], [79, 0.5], [84, 0.5], [83, 1], [79, 1],
      [81, 0.5], [79, 0.5], [77, 0.5], [76, 0.5], [74, 2],
      [74, 0.5], [77, 0.5], [81, 0.5], [86, 0.5], [84, 1], [81, 1],
      [79, 0.5], [77, 0.5], [76, 0.5], [74, 0.5], [72, 2],
      [72, 0.5], [76, 0.5], [79, 0.5], [84, 0.5], [83, 1], [79, 1],
      [81, 0.5], [83, 0.5], [84, 0.5], [86, 0.5], [88, 2],
      [86, 0.5], [84, 0.5], [83, 0.5], [81, 0.5], [79, 1], [77, 1],
      [76, 1], [74, 1], [72, 2],
    ],
    bass: [48, 41, 50, 43, 48, 41, 43, 48],
  },
  // original: the celebration melody, slow and gentle on a music box
  musicbox: {
    q: 0.4,
    beatsPerBar: 4,
    lead: 'celesta',
    perc: 'none',
    melody: [
      [84, 0.5], [88, 0.5], [91, 0.5], [96, 0.5], [95, 1], [91, 1],
      [93, 0.5], [91, 0.5], [89, 0.5], [88, 0.5], [86, 2],
      [86, 0.5], [89, 0.5], [93, 0.5], [98, 0.5], [96, 1], [93, 1],
      [91, 0.5], [89, 0.5], [88, 0.5], [86, 0.5], [84, 2],
    ],
    bass: [48, 41, 50, 43],
  },
  // Happy Birthday to You (public domain)
  birthday: {
    q: 0.37,
    beatsPerBar: 3,
    pickup: 1,
    lead: 'bell',
    perc: 'none',
    melody: [
      [67, 0.75], [67, 0.25],
      [69, 1], [67, 1], [72, 1], [71, 2], [67, 0.75], [67, 0.25],
      [69, 1], [67, 1], [74, 1], [72, 2], [67, 0.75], [67, 0.25],
      [79, 1], [76, 1], [72, 1], [71, 1], [69, 1], [77, 0.75], [77, 0.25],
      [76, 1], [72, 1], [74, 1], [72, 2],
    ],
    bass: [48, 43, 43, 48, 48, 41, 43, 48],
  },
  // original: playful minor-key Halloween tune
  spooky: {
    q: 0.3,
    beatsPerBar: 4,
    lead: 'organ',
    perc: 'none',
    melody: [
      [69, 0.5], [72, 0.5], [76, 0.5], [75, 0.5], [76, 1], [0, 1],
      [69, 0.5], [72, 0.5], [76, 0.5], [77, 0.5], [76, 1], [71, 1],
      [74, 0.5], [77, 0.5], [81, 0.5], [80, 0.5], [81, 1], [0, 1],
      [80, 0.5], [77, 0.5], [76, 0.5], [74, 0.5], [72, 0.5], [71, 0.5], [69, 1],
    ],
    bass: [45, 45, 50, 45],
  },
}

// ---------------------------------------------------------------- instruments

type Nodes = AudioScheduledSourceNode[]

function env(ctx: BaseAudioContext, out: AudioNode, t: number, peak: number, decay: number) {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(peak, t + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay)
  g.connect(out)
  return g
}

function osc(ctx: BaseAudioContext, dest: AudioNode, type: OscillatorType, freq: number, t: number, stop: number, nodes: Nodes, gain = 1) {
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.value = freq
  let n: AudioNode = o
  if (gain !== 1) {
    const g = ctx.createGain()
    g.gain.value = gain
    o.connect(g)
    n = g
  }
  n.connect(dest)
  o.start(t)
  o.stop(stop)
  nodes.push(o)
  return o
}

function lead(ctx: BaseAudioContext, out: AudioNode, kind: Track['lead'], f: number, t: number, dur: number, nodes: Nodes) {
  if (kind === 'bell' || kind === 'celesta') {
    const decay = kind === 'celesta' ? Math.max(0.5, dur * 2.2) : Math.max(0.3, dur * 1.6)
    const g = env(ctx, out, t, kind === 'celesta' ? 0.2 : 0.22, decay)
    osc(ctx, g, 'sine', f, t, t + decay + 0.05, nodes)
    osc(ctx, g, 'sine', f * 2, t, t + decay + 0.05, nodes, kind === 'celesta' ? 0.5 : 0.35)
    osc(ctx, g, 'sine', f * 3.01, t, t + decay * 0.5, nodes, 0.12)
  } else if (kind === 'pluck') {
    // guzheng-ish: bright attack through a closing low-pass, slight pitch bend into the note
    const decay = Math.max(0.35, dur * 1.8)
    const g = env(ctx, out, t, 0.2, decay)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(f * 8, t)
    lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + decay)
    lp.connect(g)
    const o = osc(ctx, lp, 'sawtooth', f, t, t + decay + 0.05, nodes, 0.6)
    o.frequency.setValueAtTime(f * 0.97, t)
    o.frequency.exponentialRampToValueAtTime(f, t + 0.06)
    osc(ctx, g, 'sine', f * 2, t, t + decay, nodes, 0.25)
  } else {
    // organ: gentle square + octave, sustained
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.03)
    g.gain.setValueAtTime(0.07, t + dur * 0.8)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.15)
    g.connect(out)
    osc(ctx, g, 'square', f, t, t + dur + 0.2, nodes, 0.5)
    osc(ctx, g, 'sine', f / 2, t, t + dur + 0.2, nodes)
  }
}

function bass(ctx: BaseAudioContext, out: AudioNode, f: number, t: number, dur: number, nodes: Nodes, vol = 0.2) {
  const g = env(ctx, out, t, vol, dur)
  osc(ctx, g, 'triangle', f, t, t + dur + 0.05, nodes)
}

let noise: AudioBuffer | null = null
function noiseHit(ctx: BaseAudioContext, out: AudioNode, t: number, vol: number, decay: number, type: BiquadFilterType, freq: number, nodes: Nodes) {
  if (!noise || noise.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.5), ctx.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  const src = ctx.createBufferSource()
  src.buffer = noise
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  const g = env(ctx, out, t, vol, decay)
  src.connect(f).connect(g)
  src.start(t)
  src.stop(t + decay + 0.05)
  nodes.push(src)
}

function drum(ctx: BaseAudioContext, out: AudioNode, t: number, vol: number, nodes: Nodes) {
  const g = env(ctx, out, t, vol, 0.35)
  const o = osc(ctx, g, 'sine', 120, t, t + 0.4, nodes)
  o.frequency.setValueAtTime(120, t)
  o.frequency.exponentialRampToValueAtTime(48, t + 0.25)
  noiseHit(ctx, out, t, vol * 0.25, 0.05, 'lowpass', 900, nodes)
}

function gong(ctx: BaseAudioContext, out: AudioNode, t: number, nodes: Nodes) {
  const g = env(ctx, out, t, 0.16, 3.2)
  for (const [m, a] of [[1, 1], [1.48, 0.5], [2.03, 0.35], [2.76, 0.2]] as const) {
    const o = osc(ctx, g, 'sine', 98 * m, t, t + 3.3, nodes, a)
    o.frequency.setValueAtTime(98 * m * 1.02, t)
    o.frequency.exponentialRampToValueAtTime(98 * m, t + 0.8)
  }
  noiseHit(ctx, out, t, 0.06, 1.2, 'bandpass', 2500, nodes)
}

// ---------------------------------------------------------------- scheduler

/** Schedules the festival tune from `start` covering at least `seconds`. Returns a stop function. */
export function scheduleMusic(id: MusicId, ctx: BaseAudioContext, out: AudioNode, start: number, seconds: number): () => void {
  if (id === 'jingle') return scheduleJingle(ctx, out, start, seconds)
  if (FILES[id]) {
    const buf = loaded.get(id)
    // not loaded (offline?): fall back to the synthesised celebration tune
    if (buf) return scheduleScore(buf, ctx, out, start, seconds)
    id = 'celebration'
  }
  const tr = TRACKS[id as keyof typeof TRACKS] ?? TRACKS.celebration
  const nodes: Nodes = []
  const loopQ = tr.melody.reduce((s, n) => s + n[1], 0)
  const loopS = loopQ * tr.q
  const loops = Math.max(1, Math.ceil(seconds / loopS))
  const pick = tr.pickup ?? 0
  for (let l = 0; l < loops; l++) {
    const base = start + l * loopS
    let t = base
    for (const [note, q] of tr.melody) {
      if (t - start > seconds) break
      if (note) lead(ctx, out, tr.lead, mtof(note), t, q * tr.q, nodes)
      t += q * tr.q
    }
    tr.bass.forEach((root, bar) => {
      const bt = base + (pick + bar * tr.beatsPerBar) * tr.q
      if (bt - start >= seconds) return
      bass(ctx, out, mtof(root), bt, tr.q * 1.8, nodes)
      if (tr.beatsPerBar === 4) bass(ctx, out, mtof(root + 7), bt + 2 * tr.q, tr.q * 1.6, nodes, 0.14)
    })
    const beats = Math.floor(loopQ)
    for (let b = 0; b < beats; b++) {
      const bt = base + b * tr.q
      if (bt - start >= seconds) break
      if (tr.perc === 'clap' && b % 2 === 1) noiseHit(ctx, out, bt, 0.12, 0.09, 'bandpass', 1500, nodes)
      if (tr.perc === 'lion') {
        // "dong · dong dong | dong · qiang ·" lion-dance pattern
        const k = b % 4
        if (k === 0 || k === 2) drum(ctx, out, bt, 0.32, nodes)
        if (k === 2) drum(ctx, out, bt + tr.q / 2, 0.22, nodes)
        if (k === 3) noiseHit(ctx, out, bt, 0.1, 0.28, 'highpass', 5000, nodes)
        if (b % 16 === 0) gong(ctx, out, bt, nodes)
      }
    }
  }
  return () => {
    for (const n of nodes) {
      try { n.stop() } catch { /* already stopped */ }
      try { n.disconnect() } catch { /* ignore */ }
    }
  }
}
