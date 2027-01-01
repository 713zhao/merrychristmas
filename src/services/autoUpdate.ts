// Safari keeps open tabs and home-screen web apps in memory for days, so a fix we
// ship may never reach a phone. When the page comes back to the foreground (and
// every 10 minutes) we check whether a newer build is live: if nothing is in
// progress the page reloads itself, otherwise a small "tap to update" bar shows.

import { getState } from '../store'
import { isNativeApp } from '../native'

function currentBuild(): string | null {
  const s = document.querySelector<HTMLScriptElement>('script[type=module][src*="assets/index-"]')
  return s?.getAttribute('src')?.match(/index-[\w-]+\.js/)?.[0] ?? null
}

async function liveBuild(): Promise<string | null> {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}?v=${Date.now()}`, { cache: 'no-store' })
    if (!r.ok) return null
    return (await r.text()).match(/assets\/(index-[\w-]+\.js)/)?.[1] ?? null
  } catch {
    return null
  }
}

function busy(): boolean {
  const s = getState()
  return !!s.subject || s.cameraActive || s.exporting || s.recordingElapsed !== null || !!document.querySelector('[role=dialog]')
}

function showBar() {
  if (document.getElementById('update-bar')) return
  const b = document.createElement('button')
  b.id = 'update-bar'
  b.type = 'button'
  b.textContent = '✨ A new version is ready: tap to update'
  b.style.cssText =
    'position:fixed;left:50%;top:max(10px,env(safe-area-inset-top));transform:translateX(-50%);z-index:9999;padding:10px 16px;border-radius:999px;border:0;background:#f5c542;color:#2a1a00;font:600 14px system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.35)'
  b.onclick = () => location.reload()
  document.body.appendChild(b)
}

export function startAutoUpdate() {
  const mine = currentBuild()
  if (isNativeApp || import.meta.env.DEV || !mine) return
  let checking = false
  const check = async () => {
    if (checking || document.hidden) return
    checking = true
    const live = await liveBuild()
    checking = false
    if (!live || live === mine) return
    if (busy()) showBar()
    else location.reload()
  }
  document.addEventListener('visibilitychange', () => void check())
  window.addEventListener('pageshow', (e) => e.persisted && void check()) // restored from the back/forward cache
  setInterval(() => void check(), 10 * 60_000)
}
