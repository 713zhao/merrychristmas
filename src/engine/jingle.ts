// Royalty-free background music: "Jingle Bells" (J. L. Pierpont, 1857 — public
// domain) synthesised live with WebAudio, so no audio files or licences needed.

const Q = 0.3 // seconds per quarter note (~100 bpm, jaunty)

// [midi note, quarters]; 0 = rest
const E = 76, D = 74, C = 72, F = 77, G = 79
const PHRASE_A: [number, number][] = [
  [E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, 0.5], [E, 4],
  [F, 1], [F, 1], [F, 1.5], [F, 0.5], [F, 1], [E, 1], [E, 1], [E, 0.5], [E, 0.5],
]
const MELODY: [number, number][] = [
  ...PHRASE_A, [E, 1], [D, 1], [D, 1], [E, 1], [D, 2], [G, 2],
  ...PHRASE_A, [G, 1], [G, 1], [F, 1], [D, 1], [C, 4],
]
// bass root per bar (16 bars)
const BASS = [48, 48, 48, 48, 53, 48, 50, 43, 48, 48, 48, 48, 53, 48, 43, 48]

export const JINGLE_LOOP_SECONDS = 64 * Q

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12)

function bell(ctx: BaseAudioContext, out: AudioNode, freq: number, t: number, dur: number, vol: number, nodes: AudioScheduledSourceNode[]) {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.25, dur * 1.6))
  g.connect(out)
  for (const [mult, amp] of [[1, 1], [2, 0.35], [3.01, 0.12]] as const) {
    const o = ctx.createOscillator()
    const og = ctx.createGain()
    o.type = 'sine'
    o.frequency.value = freq * mult
    og.gain.value = amp
    o.connect(og).connect(g)
    o.start(t)
    o.stop(t + Math.max(0.3, dur * 1.7))
    nodes.push(o)
  }
}

function bassNote(ctx: BaseAudioContext, out: AudioNode, freq: number, t: number, dur: number, vol: number, nodes: AudioScheduledSourceNode[]) {
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = 'triangle'
  o.frequency.value = freq
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(out)
  o.start(t)
  o.stop(t + dur + 0.05)
  nodes.push(o)
}

let noiseBuf: AudioBuffer | null = null
function sleighBell(ctx: BaseAudioContext, out: AudioNode, t: number, vol: number, nodes: AudioScheduledSourceNode[]) {
  if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
    noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  const src = ctx.createBufferSource()
  src.buffer = noiseBuf
  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 7000
  const g = ctx.createGain()
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
  src.connect(hp).connect(g).connect(out)
  src.start(t)
  src.stop(t + 0.15)
  nodes.push(src)
}

/** Schedules the tune from `start` covering at least `seconds`. Returns a stop function. */
export function scheduleJingle(ctx: BaseAudioContext, out: AudioNode, start: number, seconds: number): () => void {
  const nodes: AudioScheduledSourceNode[] = []
  const loops = Math.max(1, Math.ceil(seconds / JINGLE_LOOP_SECONDS))
  for (let l = 0; l < loops; l++) {
    const base = start + l * JINGLE_LOOP_SECONDS
    let t = base
    for (const [note, q] of MELODY) {
      if (t - start > seconds) break
      if (note) bell(ctx, out, mtof(note), t, q * Q, 0.22, nodes)
      t += q * Q
    }
    BASS.forEach((root, bar) => {
      for (const beat of [0, 2]) {
        const bt = base + (bar * 4 + beat) * Q
        if (bt - start < seconds) bassNote(ctx, out, mtof(root), bt, Q * 1.8, 0.2, nodes)
      }
    })
    for (let beat = 0; beat < 64; beat++) {
      const bt = base + beat * Q
      if (bt - start < seconds) sleighBell(ctx, out, bt + (beat % 2 ? Q / 2 : 0), beat % 2 ? 0.05 : 0.08, nodes)
    }
  }
  return () => {
    for (const n of nodes) {
      try { n.stop() } catch { /* already stopped */ }
      try { n.disconnect() } catch { /* ignore */ }
    }
  }
}
