/**
 * The iPhone app (capacitor.config.ts, ios/) bundles this same web app. Inside it:
 *  - the page is served from capacitor://localhost, so the AI and stats API are called on the live site
 *    (functions/api/_middleware.ts allows that origin);
 *  - <a download> and the Web Share API don't work in an app web view, so files go through the native
 *    share sheet (Save Image, Save to Files, AirDrop, WhatsApp…), and navigator.share is provided here.
 * The Capacitor plugins load only inside the app, so the website doesn't carry them.
 */
import { Capacitor } from '@capacitor/core'

export const isNativeApp = Capacitor.isNativePlatform()

/** Where /api lives: same origin on the web, the live site inside the app. */
export const API_BASE = isNativeApp ? 'https://giftcreator.pages.dev' : ''
export const api = (path: string) => `${API_BASE}${path}`

const toBase64 = (data: Blob) =>
  new Promise<string>((ok, fail) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''))
    r.onerror = () => fail(r.error)
    r.readAsDataURL(data)
  })

const safeName = (name: string) => name.replace(/[^\w.\-]+/g, '-').slice(-80) || 'greeting'

/** Write files to the app cache and open the share sheet. Rejects with AbortError when closed without sharing. */
export async function nativeShare(opts: { files?: File[]; title?: string; text?: string; url?: string }) {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
  const uris: string[] = []
  for (const f of opts.files ?? []) {
    const { uri } = await Filesystem.writeFile({ path: safeName(f.name), data: await toBase64(f), directory: Directory.Cache })
    uris.push(uri)
  }
  try {
    await Share.share({ title: opts.title, text: uris.length ? undefined : opts.text, url: uris.length ? undefined : opts.url, files: uris.length ? uris : undefined, dialogTitle: opts.title })
  } catch (e) {
    if (/cancel/i.test(String((e as Error)?.message ?? e))) throw new DOMException('Share cancelled', 'AbortError')
    throw e
  }
}

/** Give the app web view a working Web Share API, backed by the native share sheet. */
export function installNativeShare() {
  if (!isNativeApp) return
  const nav = navigator as Navigator & { share: Navigator['share']; canShare: Navigator['canShare'] }
  Object.defineProperty(nav, 'share', { configurable: true, value: (d: ShareData) => nativeShare({ files: d.files as File[] | undefined, title: d.title, text: d.text, url: d.url }) })
  Object.defineProperty(nav, 'canShare', { configurable: true, value: () => true })
  document.documentElement.classList.add('native-app')
}
