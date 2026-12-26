/**
 * Workspace — the design session. One thin top bar (wordmark · project name · ambient
 * bill total · Render), a chat rail on the left, and the stage on the right with a tab
 * strip: Viewport · References · Bill · Renders. The 3D canvas stays mounted under the
 * other tabs (unmounting would tear down the WebGL context); panels cover it.
 */
import { useState, useCallback, useEffect, lazy, Suspense, type ReactNode } from 'react'
import SceneCanvas from '../render3d/SceneCanvas'
import ChatPanel from './ChatPanel'
import MaterialPicker from './MaterialPicker'
// Stage tabs are code-split: each is its own chunk that loads on first visit (skeleton while it
// arrives), then stays mounted-but-hidden so re-switching is instant and its state (scroll,
// filters) survives. Keeps the workspace's first paint light.
const BillTab = lazy(() => import('./BillTab'))
const RendersTab = lazy(() => import('./RendersTab'))
const DrawingsTab = lazy(() => import('./DrawingsTab'))
const BuildTab = lazy(() => import('./BuildTab'))
const CatalogTab = lazy(() => import('../sourcing/CatalogTab'))
const DrawPlan = lazy(() => import('../floorplan/DrawPlan'))
const ImportPlan = lazy(() => import('../floorplan/ImportPlan'))
import { sheetKindsFor } from '../drawings/sheets'
import AssetPicker from './AssetPicker'
import { useBuildOrder } from '../sourcing/build-order'
import { fetchCatalog } from '../sourcing/catalog'
import ChunkBoundary from '../ui/ChunkBoundary'
import SourcingPanel from '../sourcing/SourcingPanel'
import SpecSheet from '../sourcing/SpecSheet'
import { useRenderSettings } from '../scene/render-settings'
import { usePathTrace } from '../render3d/path-trace-store'
import { useCameraRig } from '../render3d/camera-rig'
import { useStyleProfile } from '../refs/profile-bridge'
import { useScene } from '../scene/store'
import { useProjects } from '../projects/store'
import { useEditMemory } from '../scene/edit-memory'
import { useDecisions } from '../refs/decisions'
import { useUndoStack } from '../scene/undo-stack'
import { useView } from '../app-view'
import { useStage, type StageTab } from './stage'
import { useRenders } from './renders'
import { useRenderProgress } from './render-progress'
import { useBill } from '../sourcing/bill'
import { fmtCompact } from '../sourcing/finishes'
import { renderScene } from '../resolver/client'
import { track } from '../analytics/track'
import { DEV } from '../dev'
import { EvalScenePicker } from '../eval/EvalScenePicker'

// Order follows the project's own sequence: see the space, gather references, source it,
// price it, draw it, render it, build it. Drawings sits next to Bill because they are the two
// contract artifacts and they carry the same numbers; Build is last because it is the
// terminal state — everything before it is what Build commits to.
const TABS: { id: StageTab; label: string }[] = [
  { id: 'viewport', label: 'Viewport' },
  { id: 'catalog', label: 'Catalog' },
  { id: 'bill', label: 'Bill' },
  { id: 'drawings', label: 'Drawings' },
  { id: 'renders', label: 'Renders' },
  { id: 'build', label: 'Build' },
]

/** Live sheet count on the Drawings tab.
 *
 *  The set is never "generated" — it recompiles from the scene on every edit. That is the
 *  most interesting thing about it and it was completely invisible while it happened behind
 *  a closed tab. The badge makes it visible: describe a wall removal and the register goes
 *  from three sheets to four while you are still looking at the room. */
function SheetCount() {
  const count = useScene((s) => sheetKindsFor(s.scene).length)
  if (!count) return null
  return <span className="ml-1.5 font-data text-[10.5px] text-mute tabular-nums">{count}</span>
}

/** Inline-editable project name — click to rename, Enter/blur commits, Esc reverts. Persisted in
 *  scene.name so it survives reloads and reads back into renders and the spec sheet. */
function ProjectTitle() {
  const name = useScene((s) => s.scene.name)
  const setName = useScene((s) => s.setName)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  useEffect(() => { setDraft(name) }, [name])
  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { setEditing(false); setName(draft.trim() || name) }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          else if (e.key === 'Escape') { setDraft(name); setEditing(false) }
        }}
        className="w-[260px] bg-transparent text-center text-[13px] text-ink outline-none"
      />
    )
  }
  return (
    <button
      onClick={() => setEditing(true)}
      title="Rename project"
      className="rounded-md px-2 py-0.5 text-[13px] text-ink-soft transition-colors hover:bg-inset hover:text-ink"
    >
      {name}
    </button>
  )
}

/** Ambient project total — always in view, set in the instrument voice. Opens the Bill.
 *  Its own component so only this small button re-renders on scene mutations. */
function BillTotal() {
  const setTab = useStage((s) => s.setTab)
  const { total, approx } = useBill()
  if (total <= 0) return null
  return (
    <button
      onClick={() => setTab('bill')}
      title="Open the bill of materials"
      className="rounded-md px-2 py-1 font-data text-[12px] text-ink-soft transition-colors hover:bg-inset hover:text-ink"
    >
      {approx ? '~' : ''}{fmtCompact(total)}
    </button>
  )
}

/** Autosave state for the current project — quiet, ambient confirmation that work is being
 *  persisted to the backend (Stage B). Renders nothing until the projects layer has booted. */
function SaveStatus() {
  const status = useProjects((s) => s.status)
  const label =
    status === 'saving' ? 'Saving…'
    : status === 'saved' ? 'Saved'
    : status === 'offline' ? 'Offline'
    : status === 'error' ? 'Save failed'
    : ''
  if (!label) return null
  return (
    <span
      className="px-1.5 text-[11.5px] text-mute"
      title={status === 'offline' ? 'Backend unreachable — working from local cache' : 'Project autosave'}
    >
      {label}
    </span>
  )
}

/** A subtle shimmer placeholder shown while a lazy tab chunk is still downloading — better than
 *  a blank panel or a jump. Matches the stage's ground so the swap is calm. */
function TabSkeleton() {
  return (
    <div className="absolute inset-0 z-10 bg-ground">
      <div className="mx-auto max-w-[1180px] px-8 py-9">
        <div className="h-7 w-40 animate-pulse rounded-md bg-inset" />
        <div className="mt-3 h-4 w-72 animate-pulse rounded bg-inset" />
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-square animate-pulse rounded-xl bg-inset" style={{ animationDelay: `${i * 60}ms` }} />
          ))}
        </div>
      </div>
    </div>
  )
}

/** Tab host. All tabs lazy-load their chunk (skeleton while it arrives). `keepAlive` tabs mount on
 *  first visit and thereafter stay in the tree, hidden — instant re-switch, and scroll/filter/input
 *  state survives (worth it for the Catalog's thousands of rows). Non-keepAlive tabs unmount when
 *  hidden: cheaper than keeping them re-rendering off every scene edit in the background (the
 *  Drawings sheets regenerate on each edit — that must NOT run while the tab is closed). */
function TabPanel({ active, keepAlive = false, children }: { active: boolean; keepAlive?: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(active)
  // "Adjust state during render" — allowed, and avoids a mount-then-effect flash on first visit.
  if (active && !visited) setVisited(true)
  if (keepAlive ? !visited : !active) return null
  return (
    <div className={`absolute inset-0 z-10 ${active ? '' : 'invisible pointer-events-none'}`} aria-hidden={!active}>
      <ChunkBoundary>
        <Suspense fallback={<TabSkeleton />}>{children}</Suspense>
      </ChunkBoundary>
    </div>
  )
}

export default function Workspace() {
  const [rendering, setRendering] = useState(false)
  const [intake, setIntake] = useState<'draw' | 'import' | null>(null)
  // Phones have room for one side at a time: the design, or the chat about it.
  const [chatOpen, setChatOpen] = useState(false)
  const zoneCount = useScene((s) => s.scene.zones.length)
  const camMode = useCameraRig((s) => s.mode)
  const setCamMode = useCameraRig((s) => s.setMode)
  const canRender = camMode === 'firstperson'
  const activeProfileId = useStyleProfile((s) => s.activeId)
  const texturePbr = useRenderSettings((s) => s.texturePbr)
  const setTexturePbr = useRenderSettings((s) => s.setTexturePbr)
  const pathTracing = usePathTrace((s) => s.enabled)
  const setPathTrace = usePathTrace((s) => s.setEnabled)
  const setView = useView((s) => s.setView)
  const tab = useStage((s) => s.tab)
  const setTab = useStage((s) => s.setTab)
  const latestRender = useRenders((s) => s.renders[0]?.url ?? null)

  const manualRender = useCallback(async () => {
    if (rendering) return
    setRendering(true)
    useRenderProgress.getState().begin()
    useStage.getState().setTab('renders') // surface the staged progress card right away
    track('render_started')
    try {
      useRenders.getState().add(await renderScene(activeProfileId))
      track('render_done')
    } catch {
      track('render_failed')
    } finally {
      setRendering(false)
      useRenderProgress.getState().end()
    }
  }, [rendering, activeProfileId])

  /** Clears the chat and strips the room back to the plan the user started with.
   *
   *  This used to call resetToTemplate(), which swapped in DEMO_SCENE — so resetting your own
   *  flat replaced it with the demo apartment and threw away the plan you drew. The plan is
   *  the one thing a reset must keep. */
  const resetScene = useCallback(() => {
    if (!window.confirm('Clear the chat and empty the room back to your floor plan? This can\'t be undone.')) return
    useScene.getState().resetToShell()
    useEditMemory.getState().clear()
    useUndoStack.getState().clear()
    // A reservation is a commitment to a specific specification. Reset destroys that
    // specification, so letting the reservation outlive it would leave the Build tab
    // claiming a scheduled job for a room that no longer exists.
    useBuildOrder.getState().cancel()
    // Confirmed decisions ride into every prompt, and the resolver correctly declines to
    // re-ask something already settled. Keeping them across a reset means the second run of
    // a demo silently skips the questions the first run answered — the flat gets its wall
    // taken out with no one asked. A reset of the room is a reset of what was decided in it.
    useDecisions.getState().clear()
    useRenders.getState().clear()
    // Chat history is keyed per project; clearing the old global key wiped nothing, so Reset
    // emptied the room and left the transcript talking about furniture that was gone.
    try {
      const id = useProjects.getState().currentId
      localStorage.removeItem(id ? `wright.chat.v1:${id}` : 'wright.chat.v1')
      localStorage.removeItem('wright.chat.v1')   // pre-per-project leftovers
    } catch { /* ignore */ }
    // Force ChatPanel to rehydrate from the now-empty key.
    location.reload()
  }, [])

  // ⌘Z / Ctrl+Z to undo, ⌘⇧Z / Ctrl+Y to redo — direct manipulation, no chat round-trip.
  // Ignored while typing in an input/textarea so it doesn't fight native text undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      const key = e.key.toLowerCase()
      if (key === 'z') { e.preventDefault(); if (e.shiftKey) useUndoStack.getState().redo(); else useUndoStack.getState().undo() }
      else if (key === 'y') { e.preventDefault(); useUndoStack.getState().redo() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Warm what the user reaches for next, on idle after the workspace settles: the scraped
  // catalog (a few-thousand-row fetch) and every lazy tab chunk. First tab open is then instant
  // rather than a fetch/download wait.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 400))
    idle(() => {
      void fetchCatalog().catch(() => { /* offline is fine — the tab shows its own error */ })
      void import('../sourcing/CatalogTab')
      void import('./BillTab')
      void import('./DrawingsTab')
      void import('./RendersTab')
      void import('./BuildTab')
    })
  }, [])

  return (
    <div className="flex h-dvh w-full flex-col bg-ground text-ink print:hidden">
      <header className="relative flex items-center justify-between border-b border-hairline bg-panel px-4 py-2">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setView('home')}
            title="Home"
            className="rounded-md px-1.5 py-0.5 text-[18px] font-semibold tracking-tight text-ink transition-colors hover:bg-inset"
          >
            Wright
          </button>
        </div>

        <div className="absolute left-1/2 hidden -translate-x-1/2 md:block">
          <ProjectTitle />
        </div>

        <div className="flex items-center gap-1.5">
          <SaveStatus />
          <span className="max-sm:hidden"><BillTotal /></span>
          <button
            onClick={() => setChatOpen((v) => !v)}
            aria-pressed={chatOpen}
            className="h-9 rounded-md border border-hairline px-3 text-[12.5px] text-ink md:hidden"
          >{chatOpen ? 'Design' : 'Chat'}</button>
          <button
            onClick={resetScene}
            className="hidden rounded-md border border-hairline px-2.5 py-1 text-[11.5px] text-mute transition-colors hover:border-line hover:text-ink md:block"
            title="Reset the room to the template and clear the chat (asks first)"
          >Reset</button>
          {/* In orbit the button guides you in instead of sitting dead: one click walks into
              the room so you can frame the shot, then it becomes Render. */}
          <button
            onClick={canRender ? manualRender : () => setCamMode('firstperson')}
            disabled={rendering}
            title={canRender ? 'Render the view you’re framing' : 'Walk into the room and frame your shot, then Render'}
            className="whitespace-nowrap rounded-lg bg-ink px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-40"
          >
            {rendering ? 'Rendering…' : canRender ? 'Render' : <>Walk in<span className="max-sm:hidden"> to render</span></>}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Left — the session rail */}
        <aside className={`${chatOpen ? 'flex' : 'hidden'} w-full shrink-0 flex-col border-hairline md:flex md:w-[380px] md:border-r`}>
          <ChatPanel />
        </aside>

        {/* Right — the stage */}
        <main className={`${chatOpen ? 'hidden' : 'flex'} min-w-0 flex-1 flex-col md:flex`}>
          <nav className="flex items-center gap-0.5 overflow-x-auto border-b md:justify-center border-hairline bg-panel px-3">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`relative shrink-0 px-3 py-2 text-[12.5px] transition-colors ${
                  tab === t.id ? 'text-ink' : 'text-mute hover:text-ink-soft'
                }`}
              >
                {t.label}
                {t.id === 'drawings' && <SheetCount />}
                {tab === t.id && <span className="absolute inset-x-2.5 -bottom-px h-[2px] rounded-full bg-ink" />}
              </button>
            ))}
          </nav>

          <div className="relative min-h-0 flex-1">
            {/* The 3D canvas stays mounted whatever tab is showing — tearing it down would
                lose the WebGL context and texture cache. Panels cover it, and `active`
                pauses its frameloop so a hidden canvas costs zero GPU. */}
            <div className={`absolute inset-0 ${tab === 'viewport' ? '' : 'invisible'}`}>
              <SceneCanvas active={tab === 'viewport'} />
              <MaterialPicker />
              <SourcingPanel />

              {/* Empty project — guide the user to lay out a space instead of staring at a
                  blank viewport. Rooms are the starting point; chat edits from there. */}
              {zoneCount === 0 && (
                <div className="absolute inset-0 z-20 grid place-items-center bg-ground/85 backdrop-blur-[2px]">
                  <div className="max-w-[340px] text-center">
                    <div className="text-[19px] font-semibold tracking-tight text-ink">Let’s build your space</div>
                    <p className="mx-auto mt-2 max-w-[300px] text-[13px] leading-relaxed text-mute">
                      This project is empty. Bring in a floor plan to start, then describe what you want in chat.
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                      <button
                        onClick={() => setIntake('import')}
                        className="rounded-lg bg-brass px-4 py-2 text-[13.5px] font-semibold text-white transition-opacity hover:opacity-90"
                      >
                        Import AutoCAD
                      </button>
                      <button
                        onClick={() => setIntake('draw')}
                        className="rounded-lg border border-line px-4 py-2 text-[13.5px] text-ink transition-colors hover:border-brass"
                      >
                        Draw a plan
                      </button>
                      <button
                        onClick={() => void useProjects.getState().newExample()}
                        className="rounded-lg border border-hairline px-4 py-2 text-[13.5px] text-ink-soft transition-colors hover:border-line hover:text-ink"
                      >
                        Try an example
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Load any generated eval design into the viewport and fly around it */}
              {DEV && <EvalScenePicker />}

              {/* Texture mode A/B toggle — dev-only diagnostic */}
              {DEV && <AssetPicker />}

              {DEV && (
                <div className="absolute bottom-4 left-4 flex items-center gap-1 rounded-lg border border-hairline bg-panel p-0.5 text-[11.5px] shadow-sm">
                  {([['PBR', true], ['Procedural', false]] as const).map(([label, on]) => (
                    <button
                      key={label}
                      onClick={() => setTexturePbr(on)}
                      className={`rounded-md px-2.5 py-1 transition-colors ${
                        texturePbr === on ? 'bg-ink text-white' : 'text-ink-soft hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  {/* Path tracer, off by default and reachable only from here. It has never
                      had a visual signoff: it takes the frame black, resets on every camera
                      move, and recompiles its megakernel on every scene edit. Only turn it on
                      if you are working ON the tracer. */}
                  <button
                    onClick={() => setPathTrace(!pathTracing)}
                    title="Path tracer — unfinished; takes the frame black and stalls on every edit"
                    className={`ml-1 rounded-md px-2.5 py-1 transition-colors ${
                      pathTracing ? 'bg-ink text-white' : 'text-mute hover:text-ink'
                    }`}
                  >
                    Trace
                  </button>
                </div>
              )}
            </div>

            {/* Catalog keeps its scroll + filters alive across switches; the rest are light to
                remount and must not recompute (Drawings) while hidden. */}
            <TabPanel active={tab === 'catalog'} keepAlive><CatalogTab /></TabPanel>
            <TabPanel active={tab === 'bill'}><BillTab /></TabPanel>
            <TabPanel active={tab === 'drawings'}><DrawingsTab /></TabPanel>
            <TabPanel active={tab === 'renders'}><RendersTab /></TabPanel>
            <TabPanel active={tab === 'build'}><BuildTab /></TabPanel>
          </div>
        </main>
      </div>

      <Suspense fallback={null}>
        {intake === 'draw' && <DrawPlan onClose={() => setIntake(null)} />}
        {intake === 'import' && <ImportPlan onClose={() => setIntake(null)} />}
      </Suspense>
      <SpecSheet renderUrl={latestRender} />
    </div>
  )
}
