import { useEffect, useMemo, useState } from 'react'
import { Link } from '../router'
import { SITE_TAGLINE } from '../site'
import { fetchStats } from '../services/analytics'
import { PHOTO_SCENES } from '../engine/photoScenes'
import { daysUntil, festivalById, nextOccurrence, upcomingFestivals } from '../festivals'
import { useStore } from '../store'
import { HeroCanvas } from '../components/HeroCanvas'
import { QrCard } from '../components/QrCard'
import { ShareBar } from '../components/ShareBar'
import { SiteNav } from '../components/SiteNav'
import { Credit } from '../components/Credit'

const FEATURES = [
  { icon: '📅', title: 'Every festival, all year', text: 'New Year, Lunar New Year, Valentine’s, Easter, Mother’s & Father’s Day, Mid-Autumn, Halloween, Diwali, Thanksgiving, Christmas and birthdays. The studio opens on the next one automatically.' },
  { icon: '🎨', title: 'Become a work of art', text: 'One tap turns you into a storybook drawing, watercolour, pencil sketch, comic or pop-art print, live on camera and right on your phone. Or let AI repaint you as a hand-drawn animated film character.' },
  { icon: '🥳', title: 'Props on your face', text: 'Party hats, New Year glasses, lucky caps, bunny ears, Santa beards… they follow your face live, even with several people in the photo.' },
  { icon: '🎆', title: 'Festival animations', text: 'A midnight countdown with fireworks, a party photo booth, red doors opening onto lantern night, a lucky red envelope, Santa’s sleigh ride and more.' },
  { icon: '🎞️', title: 'Movie scenes & Movie Magic', text: 'Over 30 cinematic sets, from a rooftop countdown to a lantern street, with opening titles and a shimmering gold title. Or become a 3D movie star with AI.' },
  { icon: '🎬', title: 'Video greetings with your voice', text: 'Record a message. We add confetti, lucky coins or snow, festive lights and music (Auld Lang Syne, lion-dance drums, Jingle Bells…).' },
  { icon: '🔒', title: 'Private by design', text: 'Photos and videos are processed on your device. Nothing is uploaded unless you choose an AI effect.' },
]

const STEPS = [
  { n: 1, title: 'Pick a festival', text: 'We pick the next festival for you. Change it with one tap, and choose a scene and animation.' },
  { n: 2, title: 'Snap & transform', text: 'Pick an art style, take a selfie or video, then add props or an AI portrait.' },
  { n: 3, title: 'Share the joy', text: 'Add your message, download, and send it on WhatsApp or anywhere.' },
]

export function Landing() {
  const [made, setMade] = useState<number | null>(null)
  const fest = festivalById(useStore((s) => s.festival))!
  const days = daysUntil(fest)
  const calendar = upcomingFestivals()
  const thumbs = useMemo(() => {
    const first = PHOTO_SCENES.filter((p) => p.festival === fest.id)
    return [...first, ...PHOTO_SCENES.filter((p) => p.festival !== fest.id && PHOTO_SCENES.indexOf(p) % 3 === 0)].slice(0, 10).map((s) => ({ name: s.name, url: s.thumb }))
  }, [fest.id])
  useEffect(() => {
    fetchStats()
      .then((s) => setMade(s.totals.picture + s.totals.video + s.totals.ai_face + s.totals.ai_background))
      .catch(() => setMade(null))
  }, [])

  return (
    <div className="relative">
      <SiteNav current="about" />

      {/* hero */}
      <section id="hero" className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 px-4 pt-6 pb-16 md:grid-cols-[1.1fr_0.9fr] md:pt-12">
        <div className="space-y-6 text-center md:text-left">
          <div className="inline-flex items-center gap-2 rounded-full bg-cranberry/30 px-3 py-1 text-sm ring-1 ring-cranberry/60">
            🎁 Free · no sign-up · works on any phone
          </div>
          {days != null && days >= 0 && days < 60 && (
            <p className="text-lg font-semibold text-gold-300">
              {fest.emoji} Next up: {fest.name} {days === 0 ? 'is today!' : days === 1 ? 'is tomorrow!' : `in ${days} days`}
            </p>
          )}
          <h1 className="font-display text-5xl leading-[1.05] text-snow sm:text-6xl lg:text-7xl">
            Send a <span className="text-gold">magical</span> {fest.name} greeting, starring <span className="text-gold">you</span>
          </h1>
          <p className="text-lg text-white/80 sm:text-xl">{SITE_TAGLINE}</p>
          <div className="flex flex-wrap justify-center gap-3 md:justify-start">
            <Link to={`/?f=${fest.id}`} className="btn-primary px-6 py-3 text-lg">📸 Snap my {fest.name} card</Link>
            <a href="#share" className="btn-ghost px-6 py-3 text-lg">📤 Share with friends</a>
          </div>
          {made !== null && made > 0 && (
            <p className="text-sm text-gold-300">⭐ {made.toLocaleString()} greetings created so far</p>
          )}
        </div>
        <div className="flex justify-center">
          <div className="relative">
            <div className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gold/20 blur-3xl" />
            <HeroCanvas />
          </div>
        </div>
      </section>

      {/* scenes strip */}
      <section className="relative z-10 mx-auto max-w-6xl px-4 pb-16">
        <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none]">
          {thumbs.map((t) => (
            <figure key={t.name} className="w-36 shrink-0 overflow-hidden rounded-2xl ring-1 ring-white/15 sm:w-44">
              <img src={t.url} alt="" className="aspect-[4/5] w-full object-cover" loading="lazy" />
              <figcaption className="bg-pine-900/80 px-2 py-1.5 text-xs">{t.name}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* festival calendar */}
      <section className="relative z-10 mx-auto max-w-6xl px-4 pb-16">
        <h2 className="mb-6 text-center font-display text-4xl text-gold-300 sm:text-5xl">A greeting for every celebration</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {calendar.map((f) => {
            const at = nextOccurrence(f)
            return (
              <Link key={f.id} to={`/?f=${f.id}`} className={`card flex items-center gap-3 p-3 transition hover:bg-pine-600/80 ${f.id === fest.id ? 'ring-2 ring-gold' : ''}`}>
                <span className="text-3xl">{f.emoji}</span>
                <span>
                  <span className="block font-bold leading-tight">{f.name}</span>
                  <span className="text-xs text-white/60">{at ? at.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Any day'}</span>
                </span>
              </Link>
            )
          })}
        </div>
      </section>

      {/* features */}
      <section className="relative z-10 mx-auto max-w-6xl px-4 pb-16">
        <h2 className="mb-8 text-center font-display text-4xl text-gold-300 sm:text-5xl">Everything you need to celebrate</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="card p-5">
              <div className="text-3xl">{f.icon}</div>
              <h3 className="mt-3 text-lg font-bold">{f.title}</h3>
              <p className="mt-1 text-white/75">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* how it works */}
      <section className="relative z-10 mx-auto max-w-6xl px-4 pb-16">
        <h2 className="mb-8 text-center font-display text-4xl text-gold-300 sm:text-5xl">Ready in 3 easy steps</h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.n} className="card flex gap-4 p-5">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-cranberry font-display text-2xl">{s.n}</span>
              <div>
                <h3 className="text-lg font-bold">{s.title}</h3>
                <p className="text-white/75">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-8 text-center">
          <Link to={`/?f=${fest.id}`} className="btn-gold px-8 py-3 text-lg">{fest.emoji} Start creating, it's free</Link>
        </div>
      </section>

      {/* share + QR */}
      <section id="share" className="relative z-10 mx-auto max-w-6xl scroll-mt-6 px-4 pb-20">
        <div className="card grid items-center gap-8 p-6 md:grid-cols-[1fr_auto] md:p-10">
          <div className="space-y-4 text-center md:text-left">
            <h2 className="font-display text-4xl text-snow sm:text-5xl">Spread the joy 🎁</h2>
            <p className="text-white/80">Share Gift Creator with family, friends and colleagues. Scan the QR code, or print the poster for your office, school, club or party.</p>
            <ShareBar />
          </div>
          <QrCard />
        </div>
      </section>

      <footer className="relative z-10 space-y-2 border-t border-white/10 py-6 text-center text-sm text-white/60">
        <Credit />
        <p>
          Made with ❤️ for every celebration · <Link to="/stats" className="underline hover:text-white">Live stats</Link> · <Link to="/privacy" className="underline hover:text-white">Privacy</Link> · <Link to="/support" className="underline hover:text-white">Support</Link> · Photos stay on your device unless you use AI effects
        </p>
      </footer>
    </div>
  )
}
