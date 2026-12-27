import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { usePath } from './router'
import { track, startPresence } from './services/analytics'
import { Landing } from './pages/Landing'
import { StatsPage } from './pages/StatsPage'
import { Snowfall } from './components/Snowfall'
import { SITE_NAME, qrUrlFor } from './site'
import { getState } from './store'
import { ensureQr } from './engine/qrBadge'

void ensureQr(qrUrlFor(getState().festival))
startPresence()

const TITLES: Record<string, string> = {
  '/create': `Create your greeting · ${SITE_NAME}`,
  '/stats': `Live stats · ${SITE_NAME}`,
  '/about': `About · ${SITE_NAME}`,
}

function Root() {
  const path = usePath()
  const isStudio = path === '/' || path.startsWith('/create')
  useEffect(() => {
    document.title = TITLES[path] ?? `${SITE_NAME}: festive cards & video greetings starring you`
    track('pageview')
  }, [path])
  if (isStudio) return <App />
  return (
    <div className="relative min-h-dvh">
      <Snowfall />
      {path.startsWith('/stats') ? <StatsPage /> : <Landing />}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)

// dev-only handle for visual test harnesses (stripped from production builds)
if (import.meta.env.DEV) {
  void Promise.all([import('./engine/compositor'), import('./engine/subject'), import('./engine/vision'), import('./engine/templates'), import('./engine/draw'), import('./store'), import('./engine/exporter')]).then(
    ([compositor, subject, vision, templates, draw, store, exporter]) => {
      ;(window as unknown as { __engine: unknown }).__engine = { ...compositor, ...subject, ...vision, ...templates, ...draw, useStore: store.useStore, exporter }
    },
  )
}
