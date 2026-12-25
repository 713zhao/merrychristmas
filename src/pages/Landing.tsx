import { useEffect, useMemo, useState } from 'react'
import { Link } from '../router'
import { SITE_TAGLINE } from '../site'
import { fetchStats } from '../services/analytics'
import { PHOTO_SCENES } from '../engine/photoScenes'
import { HeroCanvas } from '../components/HeroCanvas'
import { QrCard } from '../components/QrCard'
import { ShareBar } from '../components/ShareBar'
import { SiteNav } from '../components/SiteNav'
import { Credit } from '../components/Credit'

const FEATURES = [
  { icon: '🎅', title: 'Become Santa, an elf or a reindeer', text: 'Hats, beards, antlers and glowing noses that follow your face live, even with the whole family in the photo.' },
  { icon: '🎨', title: 'Cartoon, anime & 3D magic', text: 'Instant cartoon and anime filters on your phone, plus pro-quality AI portraits powered by Google Gemini.' },
  { icon: '🏔️', title: 'Movie scenes', text: 'Cinematic sets: a cozy living room, a snowy cabin, a Christmas market, Orchard Road at night… or describe your own and let AI paint it.' },
  { icon: '🎞️', title: 'Movie Magic', text: 'Opening titles, rack focus, twinkling lights, a fairy-dust comet and a shimmering gold title. Or become a 3D animated movie star with AI.' },
  { icon: '🎬', title: 'Video greetings with your voice', text: 'Record a selfie clip and a message. We add falling snow, twinkling lights and a jingle, all in 10–30 seconds.' },
  { icon: '🔒', title: 'Private by design', text: 'Photos and videos are processed on your device. Nothing is uploaded unless you choose an AI effect.' },
]

const STEPS = [
  { n: 1, title: 'Pick a scene', text: 'Choose one of 15 festive scenes or upload your own.' },
  { n: 2, title: 'Snap & transform', text: 'Take a selfie or video, then pick Santa, elf, reindeer or cartoon.' },
  { n: 3, title: 'Share the joy', text: 'Add your message, download, and send it on WhatsApp or anywhere.' },
]

export function Landing() {
  const [made, setMade] = useState<number | null>(null)
  const thumbs = useMemo(() => PHOTO_SCENES.slice(0, 6).map((s) => ({ name: s.name, url: s.thumb })), [])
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
          <h1 className="font-display text-5xl leading-[1.05] text-snow sm:text-6xl lg:text-7xl">
            Send a <span className="text-gold">magical</span> Christmas greeting, starring <span className="text-gold">you</span>
          </h1>
          <p className="text-lg text-white/80 sm:text-xl">{SITE_TAGLINE}</p>
          <div className="flex flex-wrap justify-center gap-3 md:justify-start">
            <Link to="/" className="btn-primary px-6 py-3 text-lg">📸 Snap my Christmas card</Link>
            <a href="#share" className="btn-ghost px-6 py-3 text-lg">📤 Share with friends</a>
          </div>
          {made !== null && made > 0 && (
            <p className="text-sm text-gold-300">⭐ {made.toLocaleString()} Christmas greetings created so far</p>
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

      {/* features */}
      <section className="relative z-10 mx-auto max-w-6xl px-4 pb-16">
        <h2 className="mb-8 text-center font-display text-4xl text-gold-300 sm:text-5xl">Everything you need for Christmas cheer</h2>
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
          <Link to="/" className="btn-gold px-8 py-3 text-lg">🎄 Start creating, it's free</Link>
        </div>
      </section>

      {/* share + QR */}
      <section id="share" className="relative z-10 mx-auto max-w-6xl scroll-mt-6 px-4 pb-20">
        <div className="card grid items-center gap-8 p-6 md:grid-cols-[1fr_auto] md:p-10">
          <div className="space-y-4 text-center md:text-left">
            <h2 className="font-display text-4xl text-snow sm:text-5xl">Spread the Christmas spirit 🎁</h2>
            <p className="text-white/80">Share Christmas Gift Studio with family, friends and colleagues. Scan the QR code, or print the poster for your office, church, school or Christmas party.</p>
            <ShareBar />
          </div>
          <QrCard />
        </div>
      </section>

      <footer className="relative z-10 space-y-2 border-t border-white/10 py-6 text-center text-sm text-white/60">
        <Credit />
        <p>
          Made with ❤️ for Christmas · <Link to="/stats" className="underline hover:text-white">Live stats</Link> · Photos stay on your device unless you use AI effects
        </p>
      </footer>
    </div>
  )
}
