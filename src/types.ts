export type Mode = 'picture' | 'video'
export type Aspect = '9:16' | '4:5' | '1:1'

export type BackgroundChoice =
  | { kind: 'preset'; id: string }
  | { kind: 'image'; url: string; name: string }

export type Subject =
  | { kind: 'image'; url: string; mirror: boolean; origin: 'camera' | 'upload' | 'ai' }
  | {
      kind: 'video'
      url: string
      mirror: boolean
      origin: 'camera' | 'upload' | 'ai'
      /** Known duration in seconds (recorded clips report Infinity in some browsers). */
      duration: number
    }

export interface Voice {
  url: string
  name: string
  duration: number
  source: 'recorded' | 'upload'
}

/** Pixel style applied to the whole subject. */
export type FaceStyle = 'original' | 'cartoon' | 'anime' | 'watercolor' | 'sketch' | 'comic' | 'popart'
/** AR character accessories placed on detected faces. */
export type FaceCharacter =
  | 'none' | 'santa' | 'mrsclaus' | 'elf' | 'reindeer' | 'custom'
  | 'partyhat' | 'glasses' | 'tiara' | 'fortune' | 'zodiac' | 'hearts' | 'bunny' | 'witch'

/** Signature animation style (scene engine), see engine/templates.ts. */
export type Template =
  | 'cinema' | 'sleigh' | 'classic' | 'snowglobe' | 'singalong' | 'storyboard' | 'papercraft' | 'aurora'
  | 'countdown' | 'photobooth' | 'lantern' | 'hongbao'

export type FrameStyle = 'none' | 'gold' | 'candy' | 'holly'
export type AudioSource = 'voice' | 'clip' | 'none'

export interface Sticker {
  id: string
  emoji: string
  /** centre, normalised 0..1 of canvas */
  x: number
  y: number
  /** size as fraction of canvas width */
  size: number
}

export interface SubjectTransform {
  /** centre, normalised 0..1 of canvas */
  x: number
  y: number
  /** subject height as fraction of canvas height */
  scale: number
}

export interface GreetingText {
  title: string
  subtitle: string
  font: string
  color: string
  position: 'top' | 'bottom'
}

export interface Effects {
  snow: boolean
  lights: boolean
  sparkles: boolean
  frame: FrameStyle
  /** "Scan to make yours" QR badge linking back to the studio */
  qr: boolean
}

export type VisionStatus = 'idle' | 'loading' | 'ready' | 'error'
