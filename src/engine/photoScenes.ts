// Movie-quality scene backgrounds (pre-rendered with Gemini, served from /public/scenes).
// They are ordinary image backgrounds, so every template can use them; the
// "Movie Magic" template also reads their mood to pick snow, dust or glitter.

export type SceneMood = 'snow' | 'indoor' | 'tropical'

export interface PhotoScene {
  id: string
  name: string
  url: string
  thumb: string
  mood: SceneMood
}

const scene = (id: string, name: string, mood: SceneMood): PhotoScene => ({
  id,
  name,
  url: `/scenes/${id}.jpg`,
  thumb: `/scenes/${id}-thumb.jpg`,
  mood,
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
]

export const DEFAULT_PHOTO_SCENE = PHOTO_SCENES[0]

export function photoSceneByUrl(url: string): PhotoScene | undefined {
  return PHOTO_SCENES.find((p) => url.endsWith(p.url))
}
