export const SITE_NAME = 'Gift Creator'
export const SITE_TAGLINE = 'Turn your selfie into a magical greeting card or video for every celebration (New Year, Lunar New Year, birthdays, Christmas and more), free, in under a minute.'
/** Public URL used for sharing and the QR code (falls back to the current origin). */
export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) || window.location.origin).replace(/\/$/, '')
export const SHARE_TEXT = 'Make your own festive card or video greeting in seconds, starring you! 🎉'
/** Link for the QR code on a card: opens the studio on the same festival. */
export const qrUrlFor = (festival: string) => `${SITE_URL}/?f=${festival}`
