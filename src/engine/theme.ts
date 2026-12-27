// Festival look for the render engine: which particles fall, what the string
// lights look like, and the year / zodiac some templates print. renderFrame()
// sets it from the settings before every frame, so templates and overlays can
// read it without threading it through every call.

import type { FaceCharacter } from '../types'

export type ParticleKind = 'snow' | 'confetti' | 'coins' | 'petals' | 'hearts' | 'leaves' | 'embers' | 'stars'
export type LightKind = 'bulbs' | 'gold' | 'lanterns' | 'hearts' | 'pumpkins'

export interface Zodiac {
  en: string
  zh: string
  emoji: string
}

export interface RenderTheme {
  id: string
  particles: ParticleKind
  lights: LightKind
  /** string-light bulb colours */
  bulbs: string[]
  /** confetti / particle colours */
  colors: string[]
  /** small caption in the Movie Magic opening titles */
  intro: string
  /** the year being celebrated (New Year 2027, Year of the Goat 2027…) */
  year: number
  zodiac?: Zodiac
  /** face props of the festival (photo-booth poses) */
  props?: FaceCharacter[]
}

export const CHRISTMAS_THEME: RenderTheme = {
  id: 'christmas',
  particles: 'snow',
  lights: 'bulbs',
  bulbs: ['#ff4d4d', '#ffd84d', '#4dd2ff', '#6dff7a', '#ff8cf0', '#ffa94d'],
  colors: ['#ffffff'],
  intro: 'A CHRISTMAS GREETING',
  year: new Date().getFullYear(),
}

let active: RenderTheme = CHRISTMAS_THEME

export function setTheme(t: RenderTheme | undefined) {
  active = t ?? CHRISTMAS_THEME
}

export function theme(): RenderTheme {
  return active
}

const ZODIAC: Zodiac[] = [
  { en: 'Rat', zh: '鼠', emoji: '🐀' },
  { en: 'Ox', zh: '牛', emoji: '🐂' },
  { en: 'Tiger', zh: '虎', emoji: '🐅' },
  { en: 'Rabbit', zh: '兔', emoji: '🐇' },
  { en: 'Dragon', zh: '龙', emoji: '🐉' },
  { en: 'Snake', zh: '蛇', emoji: '🐍' },
  { en: 'Horse', zh: '马', emoji: '🐎' },
  { en: 'Goat', zh: '羊', emoji: '🐐' },
  { en: 'Monkey', zh: '猴', emoji: '🐒' },
  { en: 'Rooster', zh: '鸡', emoji: '🐓' },
  { en: 'Dog', zh: '狗', emoji: '🐕' },
  { en: 'Pig', zh: '猪', emoji: '🐖' },
]

/** Chinese zodiac animal of the lunar year that starts in `year` (2020 = Rat). */
export function zodiacOf(year: number): Zodiac {
  return ZODIAC[(((year - 2020) % 12) + 12) % 12]
}
