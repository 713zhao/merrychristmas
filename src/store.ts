import { create } from 'zustand'
import { DEFAULT_PHOTO_SCENE } from './engine/photoScenes'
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

export const STEPS = ['Size', 'Background', 'Capture', 'Face', 'Decorate'] as const
/** the studio opens on the Capture step: snap, then share */
export const START_STEP = 2

export interface AppState {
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
  bgm: { enabled: boolean; volume: number }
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
  step: START_STEP,
  mode: 'video',
  aspect: '4:5',
  template: 'cinema',
  background: { kind: 'image', url: DEFAULT_PHOTO_SCENE.url, name: DEFAULT_PHOTO_SCENE.name },
  subject: null,
  removeBg: true,
  transform: { x: 0.5, y: 0.69, scale: 0.66 },
  voice: null,
  audioSource: 'none',
  bgm: { enabled: true, volume: 0.35 },
  voiceVolume: 1,
  faceStyle: 'original',
  faceCharacter: 'santa',
  customFaceUrl: null,
  text: {
    title: 'Merry Christmas!',
    subtitle: 'With love, from all of us',
    font: 'Mountains of Christmas',
    color: '#faf7f2',
    position: 'top',
  },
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
