// Every festival the studio knows: when it is, and how it looks and sounds.
// The app opens on the next upcoming festival (detectFestival), and ?f=<id>
// in the URL picks one directly (used by the QR code on shared cards).

import type { AiFacePreset } from './services/aiService'
import type { FaceCharacter, Template } from './types'
import type { MusicId } from './engine/music'
import { zodiacOf, type LightKind, type ParticleKind, type RenderTheme } from './engine/theme'

export type FestivalId =
  | 'newyear'
  | 'cny'
  | 'valentine'
  | 'easter'
  | 'mothers'
  | 'fathers'
  | 'midautumn'
  | 'halloween'
  | 'diwali'
  | 'thanksgiving'
  | 'christmas'
  | 'birthday'

export interface Festival {
  id: FestivalId
  name: string
  emoji: string
  /** the festival's day in a given year, or null if unknown (outside the lunar tables) */
  date: ((year: number) => Date | null) | null
  /** days the festival stays "current" after its day before the next one takes over */
  after: number
  greeting: { title: string; subtitle: string; font: string }
  greetings: string[]
  /** templates offered, the first is the default */
  templates: Template[]
  /** photo scene ids (photoScenes.ts), the first is the default */
  scenes: string[]
  /** face props offered, the first is the quick-card default */
  characters: FaceCharacter[]
  stickers: string[]
  music: MusicId
  look: { particles: ParticleKind; lights: LightKind; bulbs: string[]; colors: string[]; intro: string }
  /** AI looks offered (the server builds the festival-specific prompt) */
  ai: AiFacePreset[]
  /** label of the festival's AI costume preset */
  costume?: string
  bgIdeas: string[]
  share: string
}

// ---------------------------------------------------------------- dates

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day)
/** n-th weekday (0 = Sunday) of a month, e.g. 2nd Sunday of May */
const nthWeekday = (y: number, m: number, weekday: number, n: number) => {
  const first = d(y, m, 1)
  return d(y, m, 1 + ((weekday - first.getDay() + 7) % 7) + (n - 1) * 7)
}
/** Western Easter Sunday (anonymous Gregorian algorithm) */
function easter(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100
  const dd = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - dd - g + 15) % 30, i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  return d(y, month, day)
}
/** lunar / lunisolar festivals: [month, day] per year */
const table = (t: Record<number, [number, number]>) => (y: number) => (t[y] ? d(y, t[y][0], t[y][1]) : null)

const CNY = table({ 2025: [1, 29], 2026: [2, 17], 2027: [2, 6], 2028: [1, 26], 2029: [2, 13], 2030: [2, 3], 2031: [1, 23], 2032: [2, 11], 2033: [1, 31], 2034: [2, 19], 2035: [2, 8], 2036: [1, 28] })
const MID_AUTUMN = table({ 2025: [10, 6], 2026: [9, 25], 2027: [9, 15], 2028: [10, 3], 2029: [9, 22], 2030: [9, 12], 2031: [10, 1], 2032: [9, 19], 2033: [9, 8], 2034: [9, 27], 2035: [9, 16], 2036: [10, 4] })
const DIWALI = table({ 2025: [10, 20], 2026: [11, 8], 2027: [10, 29], 2028: [10, 17], 2029: [11, 5], 2030: [10, 26], 2031: [11, 14], 2032: [11, 2], 2033: [10, 22], 2034: [11, 10], 2035: [10, 30], 2036: [10, 19] })

// ---------------------------------------------------------------- the festivals

const WARM = ['cinema', 'photobooth', 'classic', 'storyboard', 'singalong'] as Template[]

export const FESTIVALS: Festival[] = [
  {
    id: 'newyear',
    name: 'New Year',
    emoji: '🎆',
    date: (y) => d(y, 1, 1),
    after: 1,
    greeting: { title: 'Happy New Year!', subtitle: 'Cheers to a wonderful {year}', font: 'Cinzel Decorative' },
    greetings: ['Happy New Year!', 'Hello {year}!', 'Cheers to {year}!', 'New Year, New Adventures', 'Happy New Year & Best Wishes'],
    templates: ['countdown', 'photobooth', 'cinema', 'classic', 'aurora', 'singalong', 'storyboard'],
    scenes: ['nye-rooftop', 'nye-ballroom', 'nye-harbour', 'nye-home'],
    characters: ['glasses', 'partyhat', 'tiara', 'none'],
    stickers: ['🎆', '🎇', '🥂', '🍾', '🎉', '🎊', '✨', '⏰', '🪩', '🎈', '🌟', '💫'],
    music: 'auld',
    look: { particles: 'confetti', lights: 'gold', bulbs: ['#ffe9a8', '#ffd36b', '#fff4d6', '#f7c55a'], colors: ['#ffd36b', '#f4f1e8', '#c9a14a', '#ff6b9a', '#6bd4ff', '#b48cff'], intro: 'A NEW YEAR GREETING' },
    ai: ['pixar3d', 'painted', 'costume', 'anime', 'custom'],
    costume: 'Party Glam',
    bgIdeas: ['Fireworks over a snowy mountain lake', 'Golden midnight party with balloons', 'City skyline countdown at midnight', 'Gold glitter and balloon bokeh'],
    share: 'Make your own New Year greeting video in seconds: countdown, fireworks and you! 🎆',
  },
  {
    id: 'cny',
    name: 'Chinese New Year',
    emoji: '🧧',
    date: CNY,
    after: 4,
    greeting: { title: '新年快乐', subtitle: 'Happy Chinese New Year · Year of the {zodiac}', font: 'Ma Shan Zheng' },
    greetings: ['新年快乐', '恭喜发财', 'Happy Chinese New Year!', 'Happy Lunar New Year!', '万事如意', '{zodiac}年大吉'],
    templates: ['lantern', 'hongbao', 'cinema', 'classic', 'storyboard', 'singalong'],
    scenes: ['cny-street', 'cny-courtyard', 'cny-home', 'cny-lake'],
    characters: ['fortune', 'zodiac', 'none'],
    stickers: ['🧧', '🏮', '🎆', '🧨', '🍊', '🐉', '🪙', '🌸', '🥟', '🎋', '{zodiacEmoji}', '✨'],
    music: 'cny',
    look: { particles: 'coins', lights: 'lanterns', bulbs: ['#e8202a', '#ff3b30', '#d4141c'], colors: ['#ffd36b', '#e8202a', '#ff9db0'], intro: 'A LUNAR NEW YEAR GREETING' },
    ai: ['pixar3d', 'painted', 'costume', 'anime', 'custom'],
    costume: 'God of Fortune',
    bgIdeas: ['Lion dance in a lantern-lit street', 'Golden dragon over a red palace', 'Plum blossoms and red lanterns', 'Reunion dinner by the window'],
    share: 'Make your own Chinese New Year greeting in seconds: red lanterns, lucky envelopes and you! 🧧',
  },
  {
    id: 'valentine',
    name: "Valentine's Day",
    emoji: '💘',
    date: (y) => d(y, 2, 14),
    after: 0,
    greeting: { title: 'Happy Valentine’s Day', subtitle: 'You make my heart smile', font: 'Great Vibes' },
    greetings: ['Happy Valentine’s Day', 'Be My Valentine', 'Love You Always', 'You & Me', 'XOXO'],
    templates: WARM,
    scenes: ['val-garden', 'val-cafe'],
    characters: ['hearts', 'glasses', 'tiara', 'none'],
    stickers: ['💘', '💖', '💝', '🌹', '💌', '😘', '🥰', '💐', '🍫', '💍', '✨', '💕'],
    music: 'musicbox',
    look: { particles: 'hearts', lights: 'hearts', bulbs: ['#ff4d7a', '#ff8fb1', '#ffd1dc'], colors: ['#ff4d7a', '#ff8fb1', '#ffffff', '#e8202a'], intro: 'A VALENTINE' },
    ai: ['pixar3d', 'painted', 'costume', 'anime', 'custom'],
    costume: 'Cupid',
    bgIdeas: ['Rose petals and candlelight', 'Paris at night with heart lights', 'Pink sunset beach with hearts'],
    share: 'Make a Valentine video starring you, in seconds 💘',
  },
  {
    id: 'easter',
    name: 'Easter',
    emoji: '🐣',
    date: easter,
    after: 1,
    greeting: { title: 'Happy Easter!', subtitle: 'Hoppy spring wishes', font: 'Berkshire Swash' },
    greetings: ['Happy Easter!', 'Hoppy Easter!', 'Spring Blessings', 'Some Bunny Loves You'],
    templates: WARM,
    scenes: ['easter-meadow', 'easter-garden'],
    characters: ['bunny', 'partyhat', 'none'],
    stickers: ['🐣', '🐰', '🥚', '🌷', '🌼', '🦋', '🐥', '🌸', '🧺', '🍫', '✨', '🌈'],
    music: 'celebration',
    look: { particles: 'petals', lights: 'bulbs', bulbs: ['#ffd1dc', '#c9f0ff', '#fff3b0', '#d7f9c8', '#e3d1ff'], colors: ['#ffc4d6', '#fff3b0', '#c9f0ff', '#d7f9c8'], intro: 'AN EASTER GREETING' },
    ai: ['pixar3d', 'painted', 'costume', 'anime', 'custom'],
    costume: 'Easter Bunny',
    bgIdeas: ['Easter egg hunt in a blossom garden', 'Pastel spring meadow at sunrise'],
    share: 'Make an Easter greeting video starring you 🐣',
  },
  {
    id: 'mothers',
    name: "Mother's Day",
    emoji: '💐',
    date: (y) => nthWeekday(y, 5, 0, 2),
    after: 0,
    greeting: { title: 'Happy Mother’s Day', subtitle: 'Thank you for everything, Mum', font: 'Great Vibes' },
    greetings: ['Happy Mother’s Day', 'Love You, Mum', 'Best Mom Ever', 'Thank You, Mom'],
    templates: WARM,
    scenes: ['mom-garden', 'mom-tea'],
    characters: ['tiara', 'hearts', 'none'],
    stickers: ['💐', '🌷', '🌹', '💖', '👩‍👧', '🎀', '☕', '🧁', '🌸', '✨', '💝', '🥰'],
    music: 'musicbox',
    look: { particles: 'petals', lights: 'hearts', bulbs: ['#ff8fb1', '#ffd1dc', '#fff3da'], colors: ['#ffc4d6', '#ff8fb1', '#ffffff'], intro: 'FOR THE BEST MUM' },
    ai: ['pixar3d', 'painted', 'costume', 'anime', 'custom'],
    costume: 'Flower Queen',
    bgIdeas: ['Garden of peonies in the morning sun', 'Breakfast in bed with flowers'],
    share: 'Make a Mother’s Day video greeting in seconds 💐',
  },
  {
    id: 'fathers',
    name: "Father's Day",
    emoji: '👔',
    date: (y) => nthWeekday(y, 6, 0, 3),
    after: 0,
    greeting: { title: 'Happy Father’s Day', subtitle: 'To the best dad in the world', font: 'Berkshire Swash' },
    greetings: ['Happy Father’s Day', 'Best Dad Ever', 'Love You, Dad', 'My Hero, My Dad'],
    templates: WARM,
    scenes: ['dad-lake', 'dad-den'],
    characters: ['glasses', 'partyhat', 'none'],
    stickers: ['👔', '🏆', '⚽', '🎣', '🍺', '🔧', '🚗', '⛳', '💙', '⭐', '🥇', '😎'],
    music: 'celebration',
    look: { particles: 'stars', lights: 'gold', bulbs: ['#ffe9a8', '#9fd3ff', '#fff4d6'], colors: ['#ffd36b', '#9fd3ff', '#ffffff'], intro: 'FOR THE BEST DAD' },
    ai: ['pixar3d', 'painted', 'costume', 'anime', 'custom'],
    costume: 'Superhero Dad',
    bgIdeas: ['Sunset fishing on a mountain lake', 'Backyard barbecue at golden hour'],
    share: 'Make a Father’s Day video greeting in seconds 👔',
  },
  {
    id: 'midautumn',
    name: 'Mid-Autumn Festival',
    emoji: '🥮',
    date: MID_AUTUMN,
    after: 1,
    greeting: { title: '中秋快乐', subtitle: 'Happy Mid-Autumn Festival', font: 'Ma Shan Zheng' },
    greetings: ['中秋快乐', 'Happy Mid-Autumn!', '花好月圆', 'Happy Mooncake Festival'],
    templates: ['lantern', 'cinema', 'classic', 'storyboard', 'singalong'],
    scenes: ['moon-pavilion', 'moon-rooftop'],
    characters: ['bunny', 'none'],
    stickers: ['🥮', '🌕', '🏮', '🐇', '🍵', '🌙', '✨', '🍂', '🎑', '⭐'],
    music: 'cny',
    look: { particles: 'stars', lights: 'lanterns', bulbs: ['#ff9f43', '#ffd36b', '#e8202a'], colors: ['#ffd36b', '#fff4d6'], intro: 'UNDER THE FULL MOON' },
    ai: ['pixar3d', 'painted', 'costume', 'anime', 'custom'],
    costume: 'Moon Goddess',
    bgIdeas: ['Giant golden moon over a lotus pond', 'Rabbit lanterns in a night garden'],
    share: 'Make a Mid-Autumn greeting under the full moon 🥮',
  },
  {
    id: 'halloween',
    name: 'Halloween',
    emoji: '🎃',
    date: (y) => d(y, 10, 31),
    after: 0,
    greeting: { title: 'Happy Halloween!', subtitle: 'Trick or treat!', font: 'Creepster' },
    greetings: ['Happy Halloween!', 'Trick or Treat!', 'Boo!', 'Spooky Season'],
    templates: WARM,
    scenes: ['hw-pumpkins', 'hw-manor'],
    characters: ['witch', 'none'],
    stickers: ['🎃', '👻', '🦇', '🕸️', '🕷️', '🍬', '🧙', '🌕', '💀', '🍭', '🔮', '🧛'],
    music: 'spooky',
    look: { particles: 'leaves', lights: 'pumpkins', bulbs: ['#ff8c1a', '#a855f7', '#7cff6b'], colors: ['#ff8c1a', '#a855f7', '#5b2a86', '#c2410c'], intro: 'A SPOOKY GREETING' },
    ai: ['pixar3d', 'painted', 'costume', 'anime', 'custom'],
    costume: 'Witch / Wizard',
    bgIdeas: ['Cute haunted house with friendly ghosts', 'Pumpkin patch under a purple moon'],
    share: 'Make a spooky-fun Halloween video starring you 🎃',
  },
  {
    id: 'diwali',
    name: 'Diwali',
    emoji: '🪔',
    date: DIWALI,
    after: 2,
    greeting: { title: 'Happy Diwali!', subtitle: 'May the festival of lights brighten your life', font: 'Berkshire Swash' },
    greetings: ['Happy Diwali!', 'Shubh Deepavali', 'Festival of Lights', 'Wishing You Light & Joy'],
    templates: WARM,
    scenes: ['diwali-courtyard', 'diwali-rooftop'],
    characters: ['tiara', 'none'],
    stickers: ['🪔', '✨', '🎆', '🌼', '🪷', '🍬', '🎇', '🌟', '🙏', '💛'],
    music: 'celebration',
    look: { particles: 'embers', lights: 'gold', bulbs: ['#ffb347', '#ffd36b', '#ff6b35'], colors: ['#ffd36b', '#ffb347', '#ff6b35'], intro: 'THE FESTIVAL OF LIGHTS' },
    ai: ['pixar3d', 'painted', 'costume', 'anime', 'custom'],
    costume: 'Festive Royal',
    bgIdeas: ['Diya lamps and rangoli at night', 'Fireworks over a palace'],
    share: 'Make a Diwali greeting full of light ✨🪔',
  },
  {
    id: 'thanksgiving',
    name: 'Thanksgiving',
    emoji: '🦃',
    date: (y) => nthWeekday(y, 11, 4, 4),
    after: 1,
    greeting: { title: 'Happy Thanksgiving', subtitle: 'Grateful for you', font: 'Berkshire Swash' },
    greetings: ['Happy Thanksgiving', 'Give Thanks', 'Grateful & Blessed', 'Thankful for You'],
    templates: WARM,
    scenes: ['thanks-table', 'thanks-forest'],
    characters: ['none', 'partyhat'],
    stickers: ['🦃', '🍂', '🍁', '🥧', '🌽', '🎃', '🍗', '🙏', '🧡', '🌾'],
    music: 'celebration',
    look: { particles: 'leaves', lights: 'gold', bulbs: ['#ffb347', '#ffd36b', '#e8743b'], colors: ['#e8743b', '#c2410c', '#ffb347', '#8f3b1b'], intro: 'GIVING THANKS' },
    ai: ['pixar3d', 'painted', 'costume', 'anime', 'custom'],
    costume: 'Harvest Pilgrim',
    bgIdeas: ['Harvest table at sunset', 'Maple forest in golden light'],
    share: 'Make a Thanksgiving video greeting in seconds 🦃',
  },
  {
    id: 'christmas',
    name: 'Christmas',
    emoji: '🎄',
    date: (y) => d(y, 12, 25),
    after: 1,
    greeting: { title: 'Merry Christmas!', subtitle: 'With love, from all of us', font: 'Mountains of Christmas' },
    greetings: ['Merry Christmas!', 'Happy Holidays!', "Season's Greetings", 'Joy to the World', 'Merry Christmas & Happy New Year'],
    templates: ['cinema', 'sleigh', 'classic', 'snowglobe', 'singalong', 'storyboard', 'papercraft', 'aurora'],
    scenes: ['livingroom', 'cabin', 'market', 'northpole', 'grandhall', 'workshop', 'candyland', 'orchard'],
    characters: ['santa', 'mrsclaus', 'elf', 'reindeer', 'none'],
    stickers: ['🎄', '🎅', '🤶', '🦌', '⛄', '🎁', '🔔', '⭐', '❄️', '🍪', '🕯️', '🧦'],
    music: 'jingle',
    look: { particles: 'snow', lights: 'bulbs', bulbs: ['#ff4d4d', '#ffd84d', '#4dd2ff', '#6dff7a', '#ff8cf0', '#ffa94d'], colors: ['#ffffff'], intro: 'A CHRISTMAS GREETING' },
    ai: ['pixar3d', 'santa', 'mrsclaus', 'elf', 'reindeer', 'anime', 'custom'],
    bgIdeas: ['Gingerbread village at night', 'Snowy Marina Bay with fireworks', 'Candy cane forest', 'Vintage Christmas living room'],
    share: 'Make your own Christmas card or video greeting in seconds: be Santa, an elf or a cartoon! 🎄🎅',
  },
  {
    id: 'birthday',
    name: 'Birthday',
    emoji: '🎂',
    date: null,
    after: 0,
    greeting: { title: 'Happy Birthday!', subtitle: 'Wishing you the best day ever', font: 'Berkshire Swash' },
    greetings: ['Happy Birthday!', 'Make a Wish!', 'Cheers to You!', 'Another Year Awesome'],
    templates: ['photobooth', 'cinema', 'classic', 'storyboard', 'singalong'],
    scenes: ['bday-party', 'bday-garden'],
    characters: ['partyhat', 'tiara', 'glasses', 'none'],
    stickers: ['🎂', '🎈', '🎉', '🎁', '🥳', '🎊', '🍰', '🧁', '🕯️', '⭐', '🎀', '✨'],
    music: 'birthday',
    look: { particles: 'confetti', lights: 'bulbs', bulbs: ['#ff6b9a', '#ffd84d', '#6bd4ff', '#7cff6b', '#b48cff'], colors: ['#ff6b9a', '#ffd84d', '#6bd4ff', '#7cff6b', '#b48cff', '#ffffff'], intro: 'A BIRTHDAY SURPRISE' },
    ai: ['pixar3d', 'painted', 'costume', 'anime', 'custom'],
    costume: 'Party Star',
    bgIdeas: ['Balloon party in a candy-coloured room', 'Birthday picnic at sunset'],
    share: 'Make a birthday video greeting starring you in seconds 🎂',
  },
]

export const festivalById = (id: string | null | undefined): Festival | undefined => FESTIVALS.find((f) => f.id === id)

const DAY = 86400000
const startOfDay = (t: Date) => new Date(t.getFullYear(), t.getMonth(), t.getDate())

/** The next time this festival happens (today counts while it is still "current"), or null. */
export function nextOccurrence(f: Festival, now = new Date()): Date | null {
  if (!f.date) return null
  const today = startOfDay(now).getTime()
  for (let y = now.getFullYear() - 1; y <= now.getFullYear() + 1; y++) {
    const day = f.date(y)
    if (day && day.getTime() + f.after * DAY >= today) return day
  }
  return null
}

/** The festival people are most likely making a card for today: the next one that hasn't passed. */
export function detectFestival(now = new Date()): Festival {
  let best: { f: Festival; at: number } | null = null
  for (const f of FESTIVALS) {
    const at = nextOccurrence(f, now)?.getTime()
    if (at != null && (!best || at < best.at)) best = { f, at }
  }
  return best?.f ?? festivalById('birthday')!
}

/** Days from today until the festival (0 = today, negative = it was a few days ago). */
export function daysUntil(f: Festival, now = new Date()): number | null {
  const at = nextOccurrence(f, now)
  return at ? Math.round((at.getTime() - startOfDay(now).getTime()) / DAY) : null
}

/** Festivals in calendar order starting from the current one, birthday last. */
export function upcomingFestivals(now = new Date()): Festival[] {
  const dated = FESTIVALS.filter((f) => f.date)
    .map((f) => ({ f, at: nextOccurrence(f, now)?.getTime() ?? Infinity }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.f)
  return [...dated, ...FESTIVALS.filter((f) => !f.date)]
}

/** Year this occurrence celebrates (for New Year 2027 created on 27 Dec 2026, that is 2027). */
export function festivalYear(f: Festival, now = new Date()): number {
  return nextOccurrence(f, now)?.getFullYear() ?? now.getFullYear()
}

/** Fills {year}, {zodiac}, {zodiacEmoji} placeholders. */
export function fill(text: string, f: Festival, now = new Date()): string {
  const year = festivalYear(f, now)
  const z = zodiacOf(year)
  return text.replace(/\{year\}/g, String(year)).replace(/\{zodiac\}/g, f.id === 'cny' && /[\u4e00-\u9fff]/.test(text) ? z.zh : z.en).replace(/\{zodiacEmoji\}/g, z.emoji)
}

export function themeOf(f: Festival, now = new Date()): RenderTheme {
  const year = festivalYear(f, now)
  return { id: f.id, ...f.look, year, zodiac: f.id === 'cny' ? zodiacOf(year) : undefined, props: f.characters.filter((c) => c !== 'none') }
}

/** Fonts a festival's text needs, with sample text so CJK subsets get fetched too. */
export function festivalFonts(f: Festival): string[] {
  return [`700 80px "${f.greeting.font}"`, '700 80px "Cinzel Decorative"', '400 80px "Ma Shan Zheng"']
}

/** Name and icon of each face prop (some depend on the festival: year glasses, zodiac). */
export function characterInfo(c: FaceCharacter, f: Festival): { icon: string; label: string } {
  const z = zodiacOf(festivalYear(f))
  const table: Record<FaceCharacter, { icon: string; label: string }> = {
    none: { icon: '🚫', label: 'None' },
    santa: { icon: '🎅', label: 'Santa' },
    mrsclaus: { icon: '🤶', label: 'Mrs. Claus' },
    elf: { icon: '🧝', label: 'Elf' },
    reindeer: { icon: '🦌', label: 'Reindeer' },
    custom: { icon: '🔁', label: 'Face swap' },
    partyhat: { icon: '🥳', label: 'Party hat' },
    glasses: { icon: f.id === 'newyear' ? '👓' : f.id === 'valentine' ? '😍' : '🕶️', label: f.id === 'newyear' ? `${festivalYear(f)} glasses` : 'Party glasses' },
    tiara: { icon: '👑', label: f.id === 'fathers' ? 'Crown' : 'Tiara' },
    fortune: { icon: '🧧', label: 'Lucky cap' },
    zodiac: { icon: z.emoji, label: `Year of the ${z.en}` },
    hearts: { icon: '💕', label: 'Heart boppers' },
    bunny: { icon: '🐰', label: f.id === 'midautumn' ? 'Jade rabbit' : 'Bunny ears' },
    witch: { icon: '🧙', label: 'Witch hat' },
  }
  return table[c]
}

/** Title, text and file-name prefix for sharing a finished card. */
export function shareInfo(id: string) {
  const f = festivalById(id) ?? FESTIVALS[0]
  return { title: fill(f.greeting.title, f), text: `A ${f.name} greeting for you ${f.emoji}`, file: `${f.id}-greeting` }
}
