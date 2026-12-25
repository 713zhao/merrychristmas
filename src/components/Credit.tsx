export const DESIGNER = 'Eric Zhao'
export const CONTACT_EMAIL = '713.zhao@gmail.com'

/** "Designed by …, suggestions to …" line shown on every page. */
export function Credit({ className = '' }: { className?: string }) {
  return (
    <p className={`text-center text-sm text-white/65 ${className}`}>
      Designed by <span className="font-semibold text-gold-300">{DESIGNER}</span> · Suggestions?{' '}
      <a
        href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Christmas Gift Studio suggestion')}`}
        className="underline decoration-gold/60 underline-offset-2 hover:text-white"
      >
        {CONTACT_EMAIL}
      </a>
    </p>
  )
}
