/**
 * Workspace — the design session. One thin top bar (wordmark · project name · ambient
 * bill total · Render), a chat rail on the left, and the stage on the right with a tab
 * strip: Viewport · References · Bill · Renders. The 3D canvas stays mounted under the
 * other tabs (unmounting would tear down the WebGL context); panels cover it.
 */
import { useState, useCallback, useEffect } from 'react'
import SceneCanvas from '../render3d/SceneCanvas'
import RoomBuilder from '../scene/RoomBuilder'
import ChatPanel from './ChatPanel'
import MaterialPicker from './MaterialPicker'
import RefsTab from './RefsTab'
import BillTab from './BillTab'
import RendersTab from './RendersTab'
import DrawingsTab from './DrawingsTab'
import BuildTab from './BuildTab'
import { sheetKindsFor } from '../drawings/sheets'
import ReplayBar from './ReplayBar'
import AssetPicker from './AssetPicker'
import { useBuildOrder } from '../sourcing/build-order'
import CatalogTab from '../sourcing/CatalogTab'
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
import { DEV } from '../dev'

// Order follows the project's own sequence: see the space, gather references, source it,
// price it, draw it, render it, build it. Drawings sits next to Bill because they are the two
// contract artifacts and they carry the same numbers; Build is last because it is the
// terminal state — everything before it is what Build commits to.
const TABS: { id: StageTab; label: string }[] = [
  { id: 'viewport', label: 'Viewport' },
  { id: 'references', label: 'References' },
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

export default function Workspace() {
  const [rendering, setRendering] = useState(false)
  const [showBuilder, setShowBuilder] = useState(false)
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
    try {
      useRenders.getState().add(await renderScene(activeProfileId))
    } catch { /* non-fatal */ } finally {
      setRendering(false)
      useRenderProgress.getState().end()
    }
  }, [rendering, activeProfileId])

  /** Nukes scene to template + clears chat history. Useful when stale items linger across
   *  catalog refactors. */
  const resetScene = useCallback(() => {
    if (!window.confirm('Reset the room and clear the chat? This can\'t be undone.')) return
    useScene.getState().resetToTemplate()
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
    try { localStorage.removeItem('wright.chat.v1') } catch { /* ignore */ }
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

  return (
    <div className="flex h-screen w-screen flex-col bg-ground text-ink print:hidden">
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

        <div className="absolute left-1/2 -translate-x-1/2">
          <ProjectTitle />
        </div>

        <div className="flex items-center gap-1.5">
          <SaveStatus />
          <BillTotal />
          <button
            onClick={resetScene}
            className="rounded-md border border-hairline px-2.5 py-1 text-[11.5px] text-mute transition-colors hover:border-line hover:text-ink"
            title="Reset the room to the template and clear the chat (asks first)"
          >Reset</button>
          {/* In orbit the button guides you in instead of sitting dead: one click walks into
              the room so you can frame the shot, then it becomes Render. */}
          <button
            onClick={canRender ? manualRender : () => setCamMode('firstperson')}
            disabled={rendering}
            title={canRender ? 'Render the view you’re framing' : 'Walk into the room and frame your shot, then Render'}
            className="rounded-lg bg-ink px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-40"
          >
            {rendering ? 'Rendering…' : canRender ? 'Render' : 'Walk in to render'}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Left — the session rail */}
        <aside className="flex w-[380px] shrink-0 flex-col border-r border-hairline">
          <ChatPanel />
        </aside>

        {/* Right — the stage */}
        <main className="flex min-w-0 flex-1 flex-col">
          <nav className="flex items-center justify-center gap-0.5 border-b border-hairline bg-panel px-3">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`relative px-3 py-2 text-[12.5px] transition-colors ${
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
                      This project is empty. Lay out your rooms to start — then describe changes to Wright in chat.
                    </p>
                    <div className="mt-5 flex items-center justify-center gap-2">
                      <button
                        onClick={() => setShowBuilder(true)}
                        className="rounded-lg bg-brass px-4 py-2 text-[13.5px] font-semibold text-white transition-opacity hover:opacity-90"
                      >
                        Build rooms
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

              {/* Texture mode A/B toggle — dev-only diagnostic */}
              {DEV && <ReplayBar />}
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

            {tab === 'references' && <div className="absolute inset-0 z-10"><RefsTab /></div>}
            {tab === 'catalog' && <div className="absolute inset-0 z-10"><CatalogTab /></div>}
            {tab === 'bill' && <div className="absolute inset-0 z-10"><BillTab /></div>}
            {tab === 'drawings' && <div className="absolute inset-0 z-10"><DrawingsTab /></div>}
            {tab === 'renders' && <div className="absolute inset-0 z-10"><RendersTab /></div>}
            {tab === 'build' && <div className="absolute inset-0 z-10"><BuildTab /></div>}
          </div>
        </main>
      </div>

      {showBuilder && <RoomBuilder onClose={() => setShowBuilder(false)} />}
      <SpecSheet renderUrl={latestRender} />
    </div>
  )
}
