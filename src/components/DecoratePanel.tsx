import { useStore } from '../store'
import type { FrameStyle } from '../types'
import { startPreview, stopPreview } from '../engine/previewPlayer'
import { Chips, Section, Slider, Toggle } from './ui'
import { festivalById, fill } from '../festivals'
import { MUSIC_LABEL, type MusicId } from '../engine/music'

const FONTS = ['Mountains of Christmas', 'Cinzel Decorative', 'Ma Shan Zheng', 'Great Vibes', 'Berkshire Swash', 'Creepster', 'Playfair Display', 'Fredoka']
const PARTICLE_LABEL = { snow: '❄️ Snow', confetti: '🎊 Confetti', coins: '🪙 Lucky coins', petals: '🌸 Petals', hearts: '💕 Hearts', leaves: '🍂 Leaves', embers: '✨ Embers', stars: '⭐ Stars' } as const
const COLORS = ['#faf7f2', '#d4af37', '#b22234', '#163a2b', '#ffd6e0']
const FRAMES: { id: FrameStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'gold', label: '✨ Gold' },
  { id: 'candy', label: '🍬 Candy cane' },
  { id: 'holly', label: '🌿 Holly' },
]

export function DecoratePanel() {
  const mode = useStore((s) => s.mode)
  const text = useStore((s) => s.text)
  const effects = useStore((s) => s.effects)
  const stickers = useStore((s) => s.stickers)
  const bgm = useStore((s) => s.bgm)
  const voiceVolume = useStore((s) => s.voiceVolume)
  const audioSource = useStore((s) => s.audioSource)
  const previewPlaying = useStore((s) => s.previewPlaying)
  const set = useStore((s) => s.set)
  const patchText = useStore((s) => s.patchText)
  const patchEffects = useStore((s) => s.patchEffects)
  const addSticker = useStore((s) => s.addSticker)
  const removeSticker = useStore((s) => s.removeSticker)
  const theme = useStore((s) => s.theme)
  const fest = festivalById(useStore((s) => s.festival))!
  const titles = fest.greetings.map((g) => fill(g, fest))
  const stickerSet = fest.stickers.map((e) => fill(e, fest))
  const fonts = [fest.greeting.font, ...FONTS.filter((f) => f !== fest.greeting.font)]

  return (
    <div className="space-y-4">
      <Section title="Greeting">
        <input className="field font-semibold" value={text.title} maxLength={60} onChange={(e) => patchText({ title: e.target.value })} placeholder={titles[0]} />
        <div className="flex flex-wrap gap-1.5">
          {titles.map((t) => (
            <button key={t} type="button" className="chip chip-off text-xs" onClick={() => patchText({ title: t })}>{t}</button>
          ))}
        </div>
        <input className="field" value={text.subtitle} maxLength={80} onChange={(e) => patchText({ subtitle: e.target.value })} placeholder="With love, from the family" />
        <div className="flex flex-wrap gap-2">
          {fonts.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => patchText({ font: f })}
              className={`chip ${text.font === f ? 'chip-on' : 'chip-off'}`}
              style={{ fontFamily: `"${f}"`, fontWeight: 700 }}
            >
              {f === 'Ma Shan Zheng' ? '书法' : f.split(' ')[0]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Text colour ${c}`}
              onClick={() => patchText({ color: c })}
              className={`h-9 w-9 rounded-full ring-2 transition ${text.color === c ? 'ring-gold scale-110' : 'ring-white/20'}`}
              style={{ background: c }}
            />
          ))}
          <input type="color" aria-label="Custom text colour" value={text.color} onChange={(e) => patchText({ color: e.target.value })} className="h-9 w-9 cursor-pointer rounded-full bg-transparent" />
          <div className="ml-auto">
            <Chips value={text.position} options={[{ id: 'top', label: 'Top' }, { id: 'bottom', label: 'Bottom' }]} onChange={(v) => patchText({ position: v })} />
          </div>
        </div>
      </Section>

      <Section title="Festive effects">
        <div className="grid gap-2 sm:grid-cols-3">
          <Toggle checked={effects.snow} onChange={(v) => patchEffects({ snow: v })} label={PARTICLE_LABEL[theme.particles]} />
          <Toggle checked={effects.lights} onChange={(v) => patchEffects({ lights: v })} label="💡 Lights" />
          <Toggle checked={effects.sparkles} onChange={(v) => patchEffects({ sparkles: v })} label="✨ Sparkles" />
        </div>
        <Toggle checked={effects.qr} onChange={(v) => patchEffects({ qr: v })} label="📱 QR code: friends scan it to make their own" />
        <div className="text-sm text-white/70">Frame</div>
        <Chips value={effects.frame} options={FRAMES} onChange={(v) => patchEffects({ frame: v })} />
      </Section>

      <Section title="Stickers" hint="Tap to add, then drag them on the preview.">
        <div className="flex flex-wrap gap-1.5">
          {stickerSet.map((e) => (
            <button key={e} type="button" className="grid h-11 w-11 place-items-center rounded-xl bg-white/5 text-2xl hover:bg-white/15" onClick={() => addSticker(e)}>
              {e}
            </button>
          ))}
        </div>
        {stickers.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {stickers.map((s) => (
              <button key={s.id} type="button" className="chip chip-off" onClick={() => removeSticker(s.id)} title="Remove sticker">
                {s.emoji} ✕
              </button>
            ))}
          </div>
        )}
      </Section>

      {mode === 'video' && (
        <Section title="Sound">
          <Toggle checked={bgm.enabled} onChange={(v) => set({ bgm: { ...bgm, enabled: v } })} label={`${MUSIC_LABEL[bgm.music]} background music`} />
          {bgm.enabled && (
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(MUSIC_LABEL) as MusicId[]).map((m) => (
                <button key={m} type="button" className={`chip text-xs ${bgm.music === m ? 'chip-on' : 'chip-off'}`} onClick={() => set({ bgm: { ...bgm, music: m } })}>
                  {MUSIC_LABEL[m]}
                </button>
              ))}
            </div>
          )}
          {bgm.enabled && <Slider label="Music volume" value={bgm.volume} min={0} max={1} onChange={(v) => set({ bgm: { ...bgm, volume: v } })} />}
          {audioSource !== 'none' && (
            <Slider label={audioSource === 'clip' ? 'Clip volume' : 'Voice volume'} value={voiceVolume} min={0} max={1.5} onChange={(v) => set({ voiceVolume: v })} />
          )}
          <button type="button" className="btn-ghost w-full" onClick={() => (previewPlaying ? stopPreview() : void startPreview())}>
            {previewPlaying ? '⏹ Stop preview' : '▶️ Preview with sound'}
          </button>
        </Section>
      )}
    </div>
  )
}
