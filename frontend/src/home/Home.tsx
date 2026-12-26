/**
 * Home — the project front door (the Claude Design home pattern, in Wright's domain).
 * One big question, one composer card with its controls inside (attach · Look · send),
 * Look cards as starting points, and the open project below. The directive typed here
 * fires as the first chat message when the workspace opens.
 */
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useView } from '../app-view'
import { useScene } from '../scene/store'
import { useLooks } from '../refs/looks'
import { useStage } from '../workspace/stage'
import { useProjects } from '../projects/store'
import { track } from '../analytics/track'
import Credits from '../workspace/Credits'

const DrawPlan = lazy(() => import('../floorplan/DrawPlan'))
const ImportPlan = lazy(() => import('../floorplan/ImportPlan'))

export default function Home() {
  const setView = useView((s) => s.setView)
  const scene = useScene((s) => s.scene)
  const looks = useLooks((s) => s.looks)
  const activeLookId = useLooks((s) => s.activeId)
  const chooseLook = useLooks((s) => s.choose)
  const loadLooks = useLooks((s) => s.load)
  const projects = useProjects((s) => s.list)
  const currentId = useProjects((s) => s.currentId)
  const [text, setText] = useState('')
  const [intake, setIntake] = useState<'draw' | 'import' | null>(null)
  const [showCredits, setShowCredits] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const warmed = useRef(false)

  useEffect(() => { void loadLooks() }, [loadLooks])

  // Top of the funnel — one event per Home visit (the denominator every downstream rate uses).
  useEffect(() => { track('home_viewed') }, [])

  // Warm the workspace chunk (the 3D stack — three/r3f/drei, ~640 KB gz) on the FIRST intent
  // signal: focusing the composer or hovering a primary CTA. By the time the user actually
  // opens the workspace the module is decoded, so entry is instant — yet a visitor who bounces
  // off the landing page never downloads it (the page itself stays ~70 KB of JS). Idempotent.
  const warmWorkspace = useCallback(() => {
    if (warmed.current) return
    warmed.current = true
    void import('../workspace/Workspace')
  }, [])

  const openWorkspace = useCallback((directive?: string) => {
    if (directive?.trim()) useStage.getState().setPendingDirective(directive.trim())
    setView('workspace')
  }, [setView])

  const itemCount = scene.items.length
  const hasWork = itemCount > 0
  const canStart = !!text.trim() || hasWork

  return (
    <div className="flex h-dvh w-full flex-col bg-ground text-ink">
      <header className="flex items-center justify-between px-5 py-4 sm:px-8 sm:py-5">
        <span className="text-[21px] font-semibold tracking-tight">Wright</span>
        <button
          onClick={() => openWorkspace()}
          onMouseEnter={warmWorkspace}
          className="rounded-md px-2.5 py-1 text-[12.5px] text-ink-soft transition-colors hover:bg-inset hover:text-ink"
        >
          Open workspace
        </button>
      </header>

      <main className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-6">
        <div className="w-full max-w-[760px] pt-[10vh] pb-20">
          <h1 className="text-center text-[32px] sm:text-[42px] font-medium leading-tight tracking-tight">
            What are we designing?
          </h1>

          {/* The composer — one card, controls inside (the Claude Design pattern). */}
          <div className="mt-9 rounded-2xl border border-hairline bg-panel px-4 pb-3 pt-4 shadow-sm transition-colors focus-within:border-line">
            <textarea
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onFocus={warmWorkspace}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && canStart) { e.preventDefault(); openWorkspace(text) }
              }}
              placeholder="Describe what you want, or bring in a floor plan"
              rows={2}
              className="w-full resize-none bg-transparent px-1 py-1 text-[15px] leading-relaxed text-ink placeholder-mute outline-none"
            />
            <div className="mt-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {/* The two ways a plan comes in: the designer's own CAD file, or drawn on site. */}
                <button
                  onClick={() => setIntake('import')}
                  className="flex h-9 items-center whitespace-nowrap rounded-lg border border-hairline px-3 text-[12px] text-ink-soft transition-colors hover:border-line hover:text-ink"
                >
                  Import AutoCAD
                </button>
                <button
                  onClick={() => setIntake('draw')}
                  className="flex h-9 items-center whitespace-nowrap rounded-lg border border-hairline px-3 text-[12px] text-ink-soft transition-colors hover:border-line hover:text-ink"
                >
                  Draw a plan
                </button>
                <div className="hidden h-9 items-center rounded-lg border border-hairline px-3 transition-colors hover:border-line sm:flex">
                  <div className="flex flex-col justify-center leading-none">
                    <span className="text-[10px] text-mute">Look</span>
                    <select
                      value={activeLookId ?? ''}
                      onChange={(e) => { if (e.target.value) chooseLook(e.target.value) }}
                      className="-ml-0.5 cursor-pointer bg-transparent text-[12px] text-ink outline-none"
                    >
                      <option value="">None</option>
                      {looks.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                  </div>
                </div>
              </div>
              <button
                onClick={() => openWorkspace(text)}
                disabled={!canStart}
                aria-label="Start designing"
                title="Start designing"
                className="grid h-9 w-9 place-items-center rounded-lg bg-brass text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-inset disabled:text-mute"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
              </button>
            </div>
          </div>

          <div className="mt-3 text-center text-[12.5px] text-mute">
            New here?{' '}
            <button
              onClick={() => { void useProjects.getState().newExample(); openWorkspace() }}
              onMouseEnter={warmWorkspace}
              className="text-brass transition-colors hover:underline"
            >
              try an example flat
            </button>
          </div>

          {looks.length > 0 && (
            <section className="mt-14">
              <h2 className="mb-3 text-[13px] font-medium text-ink-soft">Start from a Look</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {looks.map((l) => (
                  <button
                    key={l.id}
                    onClick={() => { chooseLook(l.id); openWorkspace() }}
                    onMouseEnter={warmWorkspace}
                    className={`group rounded-xl border p-4 text-left transition-colors ${
                      l.id === activeLookId
                        ? 'border-brass bg-gold-wash'
                        : 'border-hairline bg-panel hover:border-line hover:bg-inset/50'
                    }`}
                  >
                    <div className="text-[13.5px] font-medium text-ink">{l.name}</div>
                    <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-mute">{l.description}</p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {projects.length > 0 && (
            <section className="mt-12">
              <h2 className="mb-3 text-[13px] font-medium text-ink-soft">Your projects</h2>
              <div className="flex flex-col gap-2">
                {projects.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => { void useProjects.getState().open(p.id); openWorkspace() }}
                    onMouseEnter={warmWorkspace}
                    className={`flex w-full items-center justify-between rounded-xl border bg-panel px-5 py-4 text-left transition-colors ${p.id === currentId ? 'border-line' : 'border-hairline hover:border-line'}`}
                  >
                    <div>
                      <div className="text-[14px] font-medium text-ink">{p.name || 'Untitled'}</div>
                      <div className="mt-0.5 font-data text-[11.5px] text-mute">
                        updated {new Date(p.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                        {p.id === currentId ? ' · current' : ''}
                      </div>
                    </div>
                    <span className="text-[13px] text-brass">Open →</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          <footer className="mt-16 border-t border-hairline pt-5 text-[11.5px] text-mute">
            <button onClick={() => setShowCredits(true)} className="transition-colors hover:text-ink-soft">
              3D model credits
            </button>
          </footer>
        </div>
      </main>

      <Suspense fallback={null}>
        {intake === 'draw' && <DrawPlan onClose={() => setIntake(null)} />}
        {intake === 'import' && <ImportPlan onClose={() => setIntake(null)} />}
      </Suspense>
      {showCredits && <Credits onClose={() => setShowCredits(false)} />}
    </div>
  )
}
