import { useCallback } from 'react'
import { STEPS, useStore } from './store'
import { BackgroundPicker } from './components/BackgroundPicker'
import { DecoratePanel } from './components/DecoratePanel'
import { ExportModal } from './components/ExportModal'
import { FaceTransformSelector } from './components/FaceTransformSelector'
import { MediaRecorderPanel } from './components/MediaRecorderPanel'
import { ModeSelector } from './components/ModeSelector'
import { PreviewCanvas } from './components/PreviewCanvas'
import { Snowfall } from './components/Snowfall'
import { Link } from './router'
import { Credit } from './components/Credit'
import { FestivalBar } from './components/FestivalBar'

const STEP_TITLES = [
  'Choose the size',
  'Scene & animation style',
  'Capture you (and your voice)',
  'Transform your face',
  'Decorate & export',
]
const STEP_ICONS = ['📐', '🏔️', '📷', '🎭', '✨']

export default function App() {
  const step = useStore((s) => s.step)
  const mode = useStore((s) => s.mode)
  const hasSubject = useStore((s) => !!s.subject)
  const setStep = useStore((s) => s.setStep)
  const set = useStore((s) => s.set)
  const cameraBusy = useStore((s) => s.countdown !== null || s.recordingElapsed !== null)
  const showExport = useStore((s) => s.showExport)
  const closeExport = useCallback(() => useStore.getState().set({ showExport: false }), [])

  const panels = [<ModeSelector />, <BackgroundPicker />, <MediaRecorderPanel />, <FaceTransformSelector />, <DecoratePanel />]

  return (
    <div className="relative min-h-dvh">
      <Snowfall />
      <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 pt-3 pb-2">
        <Link to="/about" className="font-display text-2xl leading-none text-gold sm:text-3xl" title="About">
          🎁 Gift <span className="text-snow">Creator</span>
        </Link>
        <div className={`flex rounded-full bg-black/25 p-1 text-sm ring-1 ring-white/10`}>
          {(['picture', 'video'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => set({ mode: m })}
              className={`rounded-full px-3 py-1.5 font-semibold transition ${mode === m ? 'bg-cranberry' : 'text-white/70 hover:text-white'}`}
            >
              {m === 'picture' ? '🖼️ Picture' : '🎬 Video'}
            </button>
          ))}
        </div>
      </header>
      <FestivalBar className="relative z-10 mx-auto max-w-7xl px-4 pb-2" />

      <main className="relative z-10 mx-auto grid max-w-7xl gap-4 [&>*]:min-w-0 px-4 pb-44 lg:grid-cols-[minmax(0,1fr)_440px] lg:pb-8">
        {/* Preview: sticky on top for mobile, sticky column on desktop */}
        <div className="sticky top-0 z-20 -mx-4 bg-pine-900/85 px-4 py-2 backdrop-blur lg:static lg:mx-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <div className="lg:sticky lg:top-4">
            <PreviewCanvas />
          </div>
        </div>

        <div className="space-y-4">
          <nav aria-label="Steps" className="grid grid-cols-5 gap-1">
            {STEPS.map((name, i) => (
              <button
                key={name}
                type="button"
                disabled={cameraBusy}
                onClick={() => setStep(i)}
                aria-current={step === i ? 'step' : undefined}
                className={`flex flex-col items-center rounded-xl px-1 py-2 text-[11px] font-semibold transition ${
                  step === i ? 'bg-gold text-pine-900' : i < step ? 'bg-pine-600/70 text-snow' : 'bg-white/5 text-white/60 hover:bg-white/10'
                }`}
              >
                <span className="text-lg leading-none">{STEP_ICONS[i]}</span>
                <span className="mt-1">{i + 1}. {name}</span>
              </button>
            ))}
          </nav>

          <h2 className="font-display text-3xl text-snow">{STEP_TITLES[step]}</h2>
          <div key={step}>{panels[step]}</div>

          <div className="fixed inset-x-0 bottom-0 z-30 space-y-2 border-t border-white/10 bg-pine-900/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:sticky lg:bottom-4 lg:rounded-2xl lg:border lg:p-3 lg:shadow-xl">
            {step === 2 && mode === 'video' && hasSubject && (
              <button type="button" className="btn-gold w-full py-3 text-lg" disabled={cameraBusy} onClick={() => set({ showExport: true })}>
                🎬 Create my video
              </button>
            )}
            <div className="flex gap-2">
            <button type="button" className="btn-ghost flex-1" disabled={step === 0 || cameraBusy} onClick={() => setStep(step - 1)}>
              ← Back
            </button>
            {step < 4 ? (
              <button type="button" className="btn-primary flex-[2]" disabled={cameraBusy} onClick={() => setStep(step + 1)}>
                Next: {STEPS[step + 1]} →
              </button>
            ) : (
              <button type="button" className="btn-gold flex-[2]" onClick={() => set({ showExport: true })}>
                ⬇️ Create my {mode === 'video' ? 'video' : 'card'}
              </button>
            )}
            </div>
          </div>
          <Credit className="pt-2" />
        </div>
      </main>
      {showExport && <ExportModal onClose={closeExport} />}
    </div>
  )
}
