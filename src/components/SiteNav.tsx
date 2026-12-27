import { Link } from '../router'
import { SITE_NAME } from '../site'

export function SiteNav({ current }: { current: 'about' | 'stats' }) {
  const item = (to: string, id: typeof current, label: string) => (
    <Link
      to={to}
      aria-current={current === id ? 'page' : undefined}
      className={`whitespace-nowrap rounded-full px-2.5 py-1.5 text-sm font-semibold transition ${current === id ? 'bg-white/15 text-snow' : 'text-white/70 hover:text-white'}`}
    >
      {label}
    </Link>
  )
  return (
    <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
      <Link to="/about" className="font-display text-xl leading-none text-gold sm:text-3xl">
        🎁 {SITE_NAME.replace(' Creator', '')} <span className="text-snow">Creator</span>
      </Link>
      <nav className="flex items-center gap-1">
        {item('/about', 'about', 'About')}
        {item('/stats', 'stats', 'Stats')}
        <Link to="/" className="btn-primary ml-1 min-h-10 whitespace-nowrap px-3 py-2 text-sm">Create ✨</Link>
      </nav>
    </header>
  )
}
