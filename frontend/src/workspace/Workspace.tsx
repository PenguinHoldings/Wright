/**
 * Workspace — the two-panel shell (main.tex §2.2). Left: Style Profile + chat directive.
 * Right: the real-time 3D view, with a manual Render button and the latest render overlay.
 */
import { useState, useCallback } from 'react'
import SceneCanvas from '../render3d/SceneCanvas'
import ChatPanel from './ChatPanel'
import StudioPanel from '../studio/StudioPanel'
import MaterialPicker from '../studio/MaterialPicker'
import { useRenderSettings } from '../scene/render-settings'
import { useStyleProfile } from '../studio/style-profile'
import { renderScene } from '../resolver/client'

export default function Workspace() {
  const [renderUrl, setRenderUrl] = useState<string | null>(null)
  const [rendering, setRendering] = useState(false)
  const activeProfileId = useStyleProfile((s) => s.activeId)
  const texturePbr = useRenderSettings((s) => s.texturePbr)
  const setTexturePbr = useRenderSettings((s) => s.setTexturePbr)

  const manualRender = useCallback(async () => {
    if (rendering) return
    setRendering(true)
    try {
      setRenderUrl(await renderScene(activeProfileId))
    } catch { /* non-fatal */ } finally {
      setRendering(false)
    }
  }, [rendering, activeProfileId])

  return (
    <div className="flex h-screen w-screen flex-col bg-wright-black text-wright-white">
      <header className="flex items-center justify-between border-b border-wright-border px-6 py-3">
        <div className="flex items-baseline gap-3">
          <span className="text-lg font-semibold tracking-tight">Wright</span>
          <span className="text-xs italic text-wright-gray">You direct. We produce.</span>
        </div>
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

          {/* Texture mode A/B toggle */}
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

          <button
            onClick={manualRender}
            disabled={rendering}
            className="absolute right-5 top-5 rounded-xl bg-wright-accent px-4 py-2 text-sm font-medium text-wright-black shadow-lg transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {rendering ? 'Rendering…' : 'Render'}
          </button>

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
