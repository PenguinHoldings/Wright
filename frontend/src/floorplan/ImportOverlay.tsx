/**
 * Floor-plan import overlay — the opening beat.
 *
 * The plan sits on the left under a scan line, the extraction steps tick through on the
 * right, and the rooms it found list out when it lands. The confirm gate is not decoration:
 * geometry that will be priced and built from should never enter the scene without someone
 * agreeing it matches the plan.
 *
 * See extract.ts on what is and is not real here.
 */
import { useEffect, useState } from 'react'
import { useScene } from '../scene/store'
import { useView } from '../app-view'
import { useStage } from '../workspace/stage'
import { extractFloorPlan, EXTRACTION_STEPS, type ExtractionResult } from './extract'

export default function ImportOverlay({ file, onClose }: { file: File; onClose: () => void }) {
  const [step, setStep] = useState(-1)
  const [result, setResult] = useState<ExtractionResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Lazy initialiser rather than a ref: the URL is read during render, and refs are not
  // meant to be. Created once per file, revoked on unmount.
  const [previewUrl] = useState(() => URL.createObjectURL(file))

  useEffect(() => () => URL.revokeObjectURL(previewUrl), [previewUrl])

  useEffect(() => {
    let live = true
    extractFloorPlan(file, (i) => { if (live) setStep(i) })
      .then((r) => { if (live) { setResult(r); setStep(EXTRACTION_STEPS.length) } })
      .catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [file])

  const accept = () => {
    if (!result) return
    useScene.getState().setScene(result.scene)
    // A fresh plan is a fresh project, so the transcript should start clean — otherwise the
    // previous run's chat rides along into the new one (and into a replayed take). The
    // Workspace remounts on the Home->workspace switch, so clearing the persisted history
    // here means ChatPanel loads empty. (App.tsx renders Home XOR Workspace.)
    try { localStorage.removeItem('wright.chat.v1') } catch { /* ignore */ }
    useStage.getState().setTab('viewport')
    useView.getState().setView('workspace')
    onClose()
  }

  const done = !!result

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/25 backdrop-blur-sm">
      <div className="w-full max-w-[860px] overflow-hidden rounded-2xl border border-hairline bg-panel shadow-xl">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_320px]">
          {/* The plan, with a scan pass while it works. */}
          <div className="relative min-h-[320px] overflow-hidden border-r border-hairline bg-inset">
            <img src={previewUrl} alt="Floor plan" className="h-full max-h-[420px] w-full object-contain p-4" />
            {!done && !error && (
              <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] animate-[planScan_2.6s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-brass to-transparent" />
            )}
          </div>

          <div className="flex flex-col p-6">
            <h2 className="text-[16px] font-medium text-ink">
              {error ? 'Import failed' : done ? 'Plan imported' : 'Reading your floor plan'}
            </h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-mute">
              {error ?? (done
                ? 'Check this matches your plan before we build on it.'
                : 'Wright is turning the drawing into a model it can design, price and draw from.')}
            </p>

            {!error && (
              <ol className="mt-5 space-y-2.5">
                {EXTRACTION_STEPS.map((s, i) => {
                  const state = step > i || done ? 'done' : step === i ? 'active' : 'idle'
                  return (
                    <li key={s.label} className="flex items-center gap-2.5">
                      <span
                        className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border text-[10px] ${
                          state === 'done' ? 'border-brass bg-brass text-white'
                          : state === 'active' ? 'border-brass text-brass'
                          : 'border-line text-mute'
                        }`}
                      >
                        {state === 'done' ? '✓' : i + 1}
                      </span>
                      <span className={`text-[12.5px] ${state === 'idle' ? 'text-mute' : 'text-ink'}`}>{s.label}</span>
                    </li>
                  )
                })}
              </ol>
            )}

            {result && (
              <div className="mt-5 border-t border-hairline pt-4">
                <div className="text-[11px] font-medium uppercase tracking-wide text-mute">
                  {result.rooms.length} rooms
                </div>
                <ul className="mt-2 max-h-[136px] space-y-1 overflow-y-auto">
                  {result.rooms.map((r) => (
                    <li key={r.name} className="flex justify-between text-[12.5px]">
                      <span className="text-ink-soft">{r.name}</span>
                      <span className="font-data text-mute">{r.area.toFixed(1)} m²</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-auto flex justify-end gap-2 pt-6">
              <button
                onClick={onClose}
                className="rounded-md px-3 py-1.5 text-[12.5px] text-mute transition-colors hover:bg-inset hover:text-ink"
              >
                Cancel
              </button>
              <button
                onClick={accept}
                disabled={!done}
                className="rounded-lg bg-brass px-4 py-1.5 text-[12.5px] font-medium text-white transition-opacity hover:opacity-90 disabled:bg-inset disabled:text-mute"
              >
                {done ? 'Open in Wright' : 'Reading…'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
