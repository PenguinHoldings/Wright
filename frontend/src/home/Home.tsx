/**
 * Home — the project front door (the Claude Design home pattern, in Wright's domain).
 * One big question, one composer card with its controls inside (attach · Look · send),
 * Look cards as starting points, and the open project below. The directive typed here
 * fires as the first chat message when the workspace opens.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useView } from '../app-view'
import { useScene } from '../scene/store'
import { useLooks } from '../refs/looks'
import { useLibrary } from '../refs/library'
import { importImageBlob } from '../refs/import'
import { useStage } from '../workspace/stage'
import { useProjects } from '../projects/store'
import RoomBuilder from '../scene/RoomBuilder'

export default function Home() {
  const setView = useView((s) => s.setView)
  const scene = useScene((s) => s.scene)
  const looks = useLooks((s) => s.looks)
  const activeLookId = useLooks((s) => s.activeId)
  const chooseLook = useLooks((s) => s.choose)
  const loadLooks = useLooks((s) => s.load)
  const refCount = useLibrary((s) => s.cards.length)
  const projects = useProjects((s) => s.list)
  const currentId = useProjects((s) => s.currentId)
  const [text, setText] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [showBuilder, setShowBuilder] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { void loadLooks() }, [loadLooks])

  const openWorkspace = useCallback((directive?: string) => {
    if (directive?.trim()) useStage.getState().setPendingDirective(directive.trim())
    setView('workspace')
  }, [setView])

  const importFiles = useCallback((files: File[]) => {
    files.filter((f) => f.type.startsWith('image/')).forEach((f) => { void importImageBlob(f, 'upload') })
  }, [])

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    importFiles(Array.from(e.dataTransfer.files))
  }, [importFiles])

  const itemCount = scene.items.length
  const hasWork = itemCount > 0
  const canStart = !!text.trim() || hasWork || refCount > 0

  return (
    <div
      className="flex h-screen w-screen flex-col bg-ground text-ink"
      onDrop={onDrop}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragOver(false) }}
    >
      <header className="flex items-center justify-between px-8 py-5">
        <span className="text-[21px] font-semibold tracking-tight">Wright</span>
        <button
          onClick={() => openWorkspace()}
          className="rounded-md px-2.5 py-1 text-[12.5px] text-ink-soft transition-colors hover:bg-inset hover:text-ink"
        >
          Open workspace
        </button>
      </header>

      <main className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-6">
        <div className="w-full max-w-[760px] pt-[10vh] pb-20">
          <h1 className="text-center text-[42px] font-medium leading-tight tracking-tight">
            What are we designing?
          </h1>

          {/* The composer — one card, controls inside (the Claude Design pattern). */}
          <div className="mt-9 rounded-2xl border border-hairline bg-panel px-4 pb-3 pt-4 shadow-sm transition-colors focus-within:border-line">
            <textarea
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && canStart) { e.preventDefault(); openWorkspace(text) }
              }}
              placeholder="Drop a floor plan, add references, or describe the space you want to make"
              rows={2}
              className="w-full resize-none bg-transparent px-1 py-1 text-[15px] leading-relaxed text-ink placeholder-mute outline-none"
            />
            <div className="mt-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => { importFiles(Array.from(e.target.files ?? [])); e.target.value = '' }}
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  title="Add reference images"
                  aria-label="Add images"
                  className="grid h-9 w-9 place-items-center rounded-lg border border-hairline text-[18px] font-normal text-ink-soft transition-colors hover:border-line hover:text-ink"
                >
                  +
                </button>
                {/* Build the space by hand — the honest path (no faked plan extraction). */}
                <button
                  onClick={() => setShowBuilder(true)}
                  title="Enter your rooms and their sizes to build the space"
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-hairline px-3 text-[12px] text-ink-soft transition-colors hover:border-line hover:text-ink"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="1" /><path d="M3 10h6M9 3v18M15 21v-6M15 15h6" />
                  </svg>
                  Build rooms
                </button>
                <div className="flex h-9 items-center rounded-lg border border-hairline px-3 transition-colors hover:border-line">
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
                {refCount > 0 && (
                  <span className="px-1 text-[12px] text-mute">
                    {refCount} reference{refCount === 1 ? '' : 's'}
                  </span>
                )}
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
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[13px] font-medium text-ink-soft">Projects</h2>
                <button
                  onClick={() => { void useProjects.getState().newProject(); openWorkspace() }}
                  className="text-[12.5px] text-brass transition-colors hover:underline"
                >
                  + New project
                </button>
              </div>
              <div className="flex flex-col gap-2">
                {projects.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => { void useProjects.getState().open(p.id); openWorkspace() }}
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
        </div>
      </main>

      {dragOver && (
        <div className="pointer-events-none fixed inset-3 z-40 grid place-items-center rounded-xl border-2 border-dashed border-brass/60 bg-gold-wash/60">
          <span className="rounded-lg bg-panel px-4 py-2 text-[13px] text-ink shadow-sm">Release to add to references</span>
        </div>
      )}

      {showBuilder && <RoomBuilder onClose={() => setShowBuilder(false)} />}
    </div>
  )
}
