export const SITE_NAME = 'Christmas Gift Studio'
export const SITE_TAGLINE = 'Turn your selfie into a magical Christmas card or video greeting, free, in under a minute.'
/** Public URL used for sharing and the QR code (falls back to the current origin). */
export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) || window.location.origin).replace(/\/$/, '')
export const SHARE_TEXT = 'Make your own Christmas card or video greeting in seconds: be Santa, an elf or a cartoon! 🎄🎅'
