/**
 * Workspace — the two-panel shell (main.tex §2.2). Left: Style Profile + chat directive.
 * Right: the real-time 3D view, with a manual Render button and the latest render overlay.
 */
import { useState, useCallback, useEffect } from 'react'
import SceneCanvas from '../render3d/SceneCanvas'
import ChatPanel from './ChatPanel'
import StudioPanel from '../studio/StudioPanel'
import MaterialPicker from '../studio/MaterialPicker'
import SourcingPanel from '../sourcing/SourcingPanel'
import ShopDrawer from '../sourcing/ShopDrawer'
import { useShopDrawer } from '../sourcing/shop-drawer-store'
import { useRenderSettings } from '../scene/render-settings'
import { useStyleProfile } from '../studio/style-profile'
import { useScene } from '../scene/store'
import { useEditMemory } from '../scene/edit-memory'
import { useUndoStack } from '../scene/undo-stack'
import { useView } from '../app-view'
import { renderScene } from '../resolver/client'
import { DEV } from '../dev'

/** Inline-editable project name — click to rename, Enter/blur commits, Esc reverts. Persisted in
 *  scene.name so it survives reloads and reads back into renders and the spec sheet. */
function ProjectTitle() {
  const name = useScene((s) => s.scene.name)
  const setName = useScene((s) => s.setName)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  useEffect(() => { setDraft(name) }, [name])
  const font = { fontVariationSettings: '"opsz" 14, "wght" 360' } as const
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
        className="w-[300px] bg-transparent text-center font-display text-[12.5px] italic text-wright-white outline-none"
        style={font}
      />
    )
  }
  return (
    <button
      onClick={() => setEditing(true)}
      title="Rename project"
      className="font-display text-[12.5px] italic text-wright-mute transition-colors hover:text-wright-white"
      style={font}
    >
      {name}
    </button>
  )
}

export default function Workspace() {
  const [renderUrl, setRenderUrl] = useState<string | null>(null)
  const [rendering, setRendering] = useState(false)
  const activeProfileId = useStyleProfile((s) => s.activeId)
  const texturePbr = useRenderSettings((s) => s.texturePbr)
  const setTexturePbr = useRenderSettings((s) => s.setTexturePbr)
  const setView = useView((s) => s.setView)
  const toggleShop = useShopDrawer((s) => s.toggle)

  const manualRender = useCallback(async () => {
    if (rendering) return
    setRendering(true)
    try {
      setRenderUrl(await renderScene(activeProfileId))
    } catch { /* non-fatal */ } finally {
      setRendering(false)
    }
  }, [rendering, activeProfileId])

  /** Nukes scene to template + clears chat history. Useful when stale items linger across
   *  catalog refactors. The Render overlay also clears so nothing dangles. */
  const resetScene = useCallback(() => {
    if (!window.confirm('Reset the room and clear the chat? This can\'t be undone.')) return
    useScene.getState().resetToTemplate()
    useEditMemory.getState().clear()
    useUndoStack.getState().clear()
    try { localStorage.removeItem('wright.chat.v1') } catch { /* ignore */ }
    setRenderUrl(null)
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
    <div className="flex h-screen w-screen flex-col bg-wright-black text-wright-white">
      <header className="relative flex items-center justify-between border-b border-wright-border/60 bg-wright-black/85 px-8 py-3.5 backdrop-blur">
        <div className="flex items-baseline gap-5">
          <span className="font-display text-[19px] tracking-tight text-wright-white" style={{ fontVariationSettings: '"opsz" 24, "wght" 460' }}>
            Wright
          </span>
        </div>

        <div className="absolute left-1/2 -translate-x-1/2">
          <ProjectTitle />
        </div>

        <button
          onClick={() => setView('studio')}
          className="group flex items-center gap-1.5 text-[12.5px] text-wright-mute transition-colors hover:text-wright-white"
        >
          <span className="text-wright-accent transition-transform group-hover:-translate-x-0.5">←</span>
          <span className="font-display" style={{ fontVariationSettings: '"opsz" 14, "wght" 380' }}>Studio</span>
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Left — Studio + directive */}
        <aside className="flex w-[420px] shrink-0 flex-col border-r border-wright-border">
          <StudioPanel />
          <div className="min-h-0 flex-1">
            <ChatPanel onRenderUrl={setRenderUrl} />
          </div>
        </aside>

        {/* Right — 3D view */}
        <main className="relative min-w-0 flex-1">
          <SceneCanvas />
          <MaterialPicker />
          <SourcingPanel />
          <ShopDrawer />

          {/* Texture mode A/B toggle — dev-only diagnostic */}
          {DEV && (
            <div className="absolute bottom-5 left-5 flex items-center gap-1 rounded-xl border border-wright-border bg-wright-surface/90 p-1 text-xs backdrop-blur">
              {([['PBR', true], ['Procedural', false]] as const).map(([label, on]) => (
                <button
                  key={label}
                  onClick={() => setTexturePbr(on)}
                  className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                    texturePbr === on ? 'bg-wright-accent text-wright-black' : 'text-wright-gray hover:text-wright-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="absolute right-5 top-5 flex items-center gap-2">
            <button
              onClick={toggleShop}
              className="rounded-xl border border-wright-border bg-wright-surface/80 px-3 py-2 text-xs uppercase tracking-wider text-wright-gray backdrop-blur transition-colors hover:border-wright-accent hover:text-wright-white"
              title="Shop this scene — bill of materials"
            >Shop</button>
            {DEV && (
              <button
                onClick={resetScene}
                className="rounded-xl border border-wright-border bg-wright-surface/80 px-3 py-2 text-xs uppercase tracking-wider text-wright-gray backdrop-blur transition-colors hover:border-wright-accent hover:text-wright-white"
                title="Reset scene + chat"
              >Reset</button>
            )}
            <button
              onClick={manualRender}
              disabled={rendering}
              className="rounded-xl bg-wright-accent px-4 py-2 text-sm font-medium text-wright-black shadow-lg transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {rendering ? 'Rendering…' : 'Render'}
            </button>
          </div>

          {renderUrl && (
            <div className="absolute bottom-5 right-5 w-[380px] overflow-hidden rounded-xl ring-1 ring-wright-border shadow-2xl">
              <img src={renderUrl} alt="Latest render" className="w-full object-cover" />
              <button
                onClick={() => setRenderUrl(null)}
                className="absolute right-2 top-2 rounded-full bg-wright-black/70 px-2 py-0.5 text-xs text-wright-white hover:bg-wright-black"
              >✕</button>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
