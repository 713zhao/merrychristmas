import { create } from 'zustand'
import { photoSceneById, PHOTO_SCENES } from './engine/photoScenes'
import type { MusicId } from './engine/music'
import type { RenderTheme } from './engine/theme'
import { ensureQr } from './engine/qrBadge'
import { qrUrlFor } from './site'
import { detectFestival, festivalById, festivalFonts, fill, themeOf, type Festival, type FestivalId } from './festivals'
import type {
  Aspect,
  AudioSource,
  BackgroundChoice,
  Effects,
  FaceCharacter,
  FaceStyle,
  GreetingText,
  Mode,
  Sticker,
  Subject,
  SubjectTransform,
  VisionStatus,
  Voice,
  Template,
} from './types'

/** The festival in the link (?f=cny), else the next one coming up. */
function initialFestival(): Festival {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('f') : null
  return festivalById(q) ?? detectFestival()
}

/** Everything a festival switches: template, scene, greeting, face prop, music and look. */
function festivalDefaults(f: Festival) {
  const scene = photoSceneById(f.scenes[0]) ?? PHOTO_SCENES[0]
  return {
    festival: f.id,
    theme: themeOf(f),
    template: f.templates[0],
    background: { kind: 'image', url: scene.url, name: scene.name } as BackgroundChoice,
    faceCharacter: f.characters[0],
    text: { title: fill(f.greeting.title, f), subtitle: fill(f.greeting.subtitle, f), font: f.greeting.font, color: '#faf7f2', position: 'top' } as GreetingText,
    stickers: [] as Sticker[],
  }
}

/** Fetch the festival's fonts early: canvas text never triggers a web-font download by itself. */
export function loadFestivalFonts(f: Festival) {
  const sample = `${fill(f.greeting.title, f)} ${fill(f.greeting.subtitle, f)} ${f.greetings.map((g) => fill(g, f)).join(' ')} 福大吉利月春羊 0123456789`
  for (const font of festivalFonts(f)) void document.fonts?.load(font, sample).catch(() => {})
}

const FIRST = initialFestival()

export const STEPS = ['Size', 'Background', 'Capture', 'Face', 'Decorate'] as const
/** the studio opens on the Capture step: snap, then share */
export const START_STEP = 2

export interface AppState {
  festival: FestivalId
  /** render look of the festival (particles, lights, year) */
  theme: RenderTheme
  step: number
  mode: Mode
  aspect: Aspect
  /** signature animation style */
  template: Template
  background: BackgroundChoice
  subject: Subject | null
  removeBg: boolean
  transform: SubjectTransform
  voice: Voice | null
  audioSource: AudioSource
  bgm: { enabled: boolean; volume: number; music: MusicId }
  voiceVolume: number
  faceStyle: FaceStyle
  faceCharacter: FaceCharacter
  customFaceUrl: string | null
  text: GreetingText
  effects: Effects
  stickers: Sticker[]

  // transient UI state shared with the preview canvas
  cameraActive: boolean
  countdown: number | null
  recordingElapsed: number | null
  visionStatus: VisionStatus
  visionError: string | null
  exporting: boolean
  previewPlaying: boolean
  /** export dialog open */
  showExport: boolean

  set: (patch: Partial<AppState>) => void
  /** switch festival: resets template, scene, greeting, face prop and music to the festival's */
  setFestival: (id: FestivalId) => void
  setStep: (step: number) => void
  setSubject: (subject: Subject | null) => void
  setVoice: (voice: Voice | null) => void
  patchText: (patch: Partial<GreetingText>) => void
  patchEffects: (patch: Partial<Effects>) => void
  patchTransform: (patch: Partial<SubjectTransform>) => void
  addSticker: (emoji: string) => void
  moveSticker: (id: string, x: number, y: number) => void
  removeSticker: (id: string) => void
}

let stickerSeq = 0

/** Revoke blob URLs we created once they are replaced, to free memory. */
function revokeIfBlob(url: string | undefined | null) {
  if (url && url.startsWith('blob:')) URL.revokeObjectURL(url)
}

export const useStore = create<AppState>((set, get) => ({
  ...festivalDefaults(FIRST),
  step: START_STEP,
  mode: 'video',
  aspect: '4:5',
  subject: null,
  removeBg: true,
  transform: { x: 0.5, y: 0.69, scale: 0.66 },
  voice: null,
  audioSource: 'none',
  bgm: { enabled: true, volume: 0.35, music: FIRST.music },
  voiceVolume: 1,
  faceStyle: 'original',
  customFaceUrl: null,
  effects: { snow: true, lights: true, sparkles: false, frame: 'none', qr: true },
  stickers: [],

  cameraActive: false,
  countdown: null,
  recordingElapsed: null,
  visionStatus: 'idle',
  visionError: null,
  exporting: false,
  previewPlaying: false,
  showExport: false,

  set: (patch) => set(patch),
  setFestival: (id) => {
    const f = festivalById(id)
    if (!f || f.id === get().festival) return
    loadFestivalFonts(f)
    void ensureQr(qrUrlFor(f.id))
    const d = festivalDefaults(f)
    // keep the person's own photo, voice and layout; swap the festive parts
    set({ ...d, faceCharacter: get().faceCharacter === 'custom' ? 'custom' : d.faceCharacter, bgm: { ...get().bgm, music: f.music } })
    const url = new URL(location.href)
    url.searchParams.set('f', f.id)
    history.replaceState(history.state, '', url)
  },
  setStep: (step) => set({ step: Math.max(0, Math.min(4, step)) }),
  setSubject: (subject) => {
    const prev = get().subject
    if (prev && prev.url !== subject?.url) revokeIfBlob(prev.url)
    const audioSource: AudioSource = get().voice
      ? 'voice'
      : subject?.kind === 'video'
        ? 'clip'
        : 'none'
    set({ subject, audioSource })
  },
  setVoice: (voice) => {
    const prev = get().voice
    if (prev && prev.url !== voice?.url) revokeIfBlob(prev.url)
    const subject = get().subject
    set({
      voice,
      audioSource: voice ? 'voice' : subject?.kind === 'video' ? 'clip' : 'none',
    })
  },
  patchText: (patch) => set({ text: { ...get().text, ...patch } }),
  patchEffects: (patch) => set({ effects: { ...get().effects, ...patch } }),
  patchTransform: (patch) => set({ transform: { ...get().transform, ...patch } }),
  addSticker: (emoji) => {
    const n = get().stickers.length
    const sticker: Sticker = {
      id: `s${++stickerSeq}`,
      emoji,
      // scatter new stickers around the lower corners so they don't cover faces
      x: [0.15, 0.15, 0.85, 0.32, 0.85][n % 5],
      y: [0.82, 0.6, 0.5, 0.9, 0.3][n % 5],
      size: 0.13,
    }
    set({ stickers: [...get().stickers, sticker] })
  },
  moveSticker: (id, x, y) =>
    set({ stickers: get().stickers.map((s) => (s.id === id ? { ...s, x, y } : s)) }),
  removeSticker: (id) => set({ stickers: get().stickers.filter((s) => s.id !== id) }),
}))

export const getState = () => useStore.getState()

if (typeof document !== 'undefined') loadFestivalFonts(FIRST)
