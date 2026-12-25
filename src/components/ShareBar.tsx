import { useState } from 'react'
import { SHARE_TEXT, SITE_URL } from '../site'
import { track } from '../services/analytics'

const enc = encodeURIComponent

export function ShareBar({ url = SITE_URL, text = SHARE_TEXT, compact = false }: { url?: string; text?: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false)
  const links = [
    { id: 'whatsapp', label: 'WhatsApp', icon: '💬', bg: 'bg-[#25D366] text-[#0b2b17]', href: `https://wa.me/?text=${enc(`${text} ${url}`)}` },
    { id: 'facebook', label: 'Facebook', icon: 'f', bg: 'bg-[#1877F2] text-white', href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
    { id: 'x', label: 'X', icon: '𝕏', bg: 'bg-black text-white', href: `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}` },
    { id: 'telegram', label: 'Telegram', icon: '✈️', bg: 'bg-[#229ED9] text-white', href: `https://t.me/share/url?url=${enc(url)}&text=${enc(text)}` },
    { id: 'email', label: 'Email', icon: '✉️', bg: 'bg-white/15 text-snow', href: `mailto:?subject=${enc('Make your own Christmas greeting 🎄')}&body=${enc(`${text}\n\n${url}`)}` },
  ]
  const canNative = typeof navigator !== 'undefined' && !!navigator.share

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      window.prompt('Copy this link:', url)
    }
    setCopied(true)
    track('share')
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className={`flex flex-wrap gap-2 ${compact ? '' : 'justify-center'}`}>
      {canNative && (
        <button
          type="button"
          className="btn-gold"
          onClick={async () => {
            try {
              await navigator.share({ title: 'Christmas Gift Studio', text, url })
              track('share')
            } catch { /* cancelled */ }
          }}
        >
          📤 Share
        </button>
      )}
      {links.map((l) => (
        <a
          key={l.id}
          href={l.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track('share')}
          className={`btn ${l.bg} hover:opacity-90`}
          aria-label={`Share on ${l.label}`}
        >
          <span className="font-bold">{l.icon}</span>
          {!compact && <span>{l.label}</span>}
        </a>
      ))}
      <button type="button" className="btn-ghost" onClick={copy}>
        {copied ? '✅ Copied!' : '🔗 Copy link'}
      </button>
    </div>
  )
}
