// Movie-quality scene backgrounds (pre-rendered with Gemini, served from /public/scenes).
// They are ordinary image backgrounds, so every template can use them; the
// "Movie Magic" template also reads their mood to pick snow, dust or glitter.

export type SceneMood = 'snow' | 'indoor' | 'tropical' | 'night'

export interface PhotoScene {
  id: string
  name: string
  url: string
  thumb: string
  mood: SceneMood
  festival: string
}

const scene = (id: string, name: string, mood: SceneMood, festival = 'christmas'): PhotoScene => ({
  id,
  name,
  url: `/scenes/${id}.jpg`,
  thumb: `/scenes/${id}-thumb.jpg`,
  mood,
  festival,
})

export const PHOTO_SCENES: PhotoScene[] = [
  scene('livingroom', 'Cozy Living Room', 'indoor'),
  scene('cabin', 'Snowy Cabin', 'snow'),
  scene('market', 'Christmas Market', 'snow'),
  scene('northpole', 'North Pole Aurora', 'snow'),
  scene('grandhall', 'Golden Ballroom', 'indoor'),
  scene('workshop', "Santa's Workshop", 'indoor'),
  scene('candyland', 'Candy Land', 'snow'),
  scene('orchard', 'Orchard Road Night', 'tropical'),
  scene('nye-rooftop', 'Rooftop Countdown', 'night', 'newyear'),
  scene('nye-ballroom', 'Midnight Ballroom', 'indoor', 'newyear'),
  scene('nye-harbour', 'Harbour Fireworks', 'night', 'newyear'),
  scene('nye-home', 'House Party', 'indoor', 'newyear'),
  scene('cny-street', 'Lantern Street', 'night', 'cny'),
  scene('cny-courtyard', 'Plum Blossom Courtyard', 'night', 'cny'),
  scene('cny-home', 'Reunion Dinner', 'indoor', 'cny'),
  scene('cny-lake', 'Sky Lantern Lake', 'night', 'cny'),
  scene('val-garden', 'Rose Garden', 'night', 'valentine'),
  scene('val-cafe', 'Candle-lit Café', 'night', 'valentine'),
  scene('easter-meadow', 'Spring Meadow', 'tropical', 'easter'),
  scene('easter-garden', 'Egg Garden', 'tropical', 'easter'),
  scene('mom-garden', 'Flower Garden', 'tropical', 'mothers'),
  scene('mom-tea', 'Afternoon Tea', 'indoor', 'mothers'),
  scene('dad-lake', 'Sunset Lake', 'night', 'fathers'),
  scene('dad-den', 'Cosy Den', 'indoor', 'fathers'),
  scene('moon-pavilion', 'Moon Pavilion', 'night', 'midautumn'),
  scene('moon-rooftop', 'Moonlit Rooftop', 'night', 'midautumn'),
  scene('hw-pumpkins', 'Pumpkin Patch', 'night', 'halloween'),
  scene('hw-manor', 'Haunted Manor', 'night', 'halloween'),
  scene('diwali-courtyard', 'Diya Courtyard', 'night', 'diwali'),
  scene('diwali-rooftop', 'Diwali Rooftop', 'night', 'diwali'),
  scene('thanks-table', 'Harvest Table', 'indoor', 'thanksgiving'),
  scene('thanks-forest', 'Autumn Forest', 'tropical', 'thanksgiving'),
  scene('bday-party', 'Balloon Party', 'indoor', 'birthday'),
  scene('bday-garden', 'Garden Party', 'night', 'birthday'),
]

export const scenesFor = (festival: string) => PHOTO_SCENES.filter((p) => p.festival === festival)
export const photoSceneById = (id: string) => PHOTO_SCENES.find((p) => p.id === id)

export const DEFAULT_PHOTO_SCENE = PHOTO_SCENES[0]

export function photoSceneByUrl(url: string): PhotoScene | undefined {
  return PHOTO_SCENES.find((p) => url.endsWith(p.url))
}
