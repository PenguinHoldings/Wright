import { useState, useRef, useCallback, lazy, Suspense } from 'react'
import { type PascalScene, createTestScene } from './lib/pascal-scene'

const PascalViewer = lazy(() => import('./components/PascalViewer'))
const ViewerToolbar = lazy(() => import('./components/ViewerToolbar'))

// ── Types ───────────────────────────────────────────────────────────────────

interface FloorPlan {
  preview: string
  url: string | null
}

interface Generation {
  id: string
  type: 'topdown' | 'room'
  imageUrl: string
  prompt: string
  roomName?: string
}

type FloorPlanModel = 'flux-canny' | 'nano-banana'
type ViewMode = '2d' | '3d'

// ── App ─────────────────────────────────────────────────────────────────────

function App() {
  // Floor plan
  const [floorPlan, setFloorPlan] = useState<FloorPlan | null>(null)
  const [stylePrompt, setStylePrompt] = useState('')
  const [model, setModel] = useState<FloorPlanModel>('nano-banana')
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 3D scene
  const [pascalScene, setPascalScene] = useState<PascalScene | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('2d')
  const [interpreting, setInterpreting] = useState(false)

  // Generations
  const [generations, setGenerations] = useState<Generation[]>([])
  const [currentIndex, setCurrentIndex] = useState(-1)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Canvas pan/zoom
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const isPanning = useRef(false)
  const lastMouse = useRef({ x: 0, y: 0 })

  const currentGen = currentIndex >= 0 ? generations[currentIndex] : null
  const floorPlanReady = floorPlan?.url !== null && floorPlan?.url !== undefined

  // ── Floor plan upload ──────────────────────────────────────────────────

  const uploadFloorPlan = useCallback(async (file: File) => {
    const preview = URL.createObjectURL(file)
    setFloorPlan({ preview, url: null })
    setGenerations([])
    setCurrentIndex(-1)
    setPascalScene(null)
    setViewMode('2d')
    setError(null)

    const formData = new FormData()
    formData.append('file', file)

    try {
      const res = await fetch('/api/upload', { method: 'POST', body: formData })
      const data = await res.json()
      setFloorPlan({ preview, url: data.url })
    } catch {
      setFloorPlan(null)
      setError('Failed to upload floor plan')
    }
  }, [])

  const handleFiles = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) return
      uploadFloorPlan(files[0])
    },
    [uploadFloorPlan],
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      handleFiles(e.dataTransfer.files)
    },
    [handleFiles],
  )

  const removeFloorPlan = () => {
    if (floorPlan) URL.revokeObjectURL(floorPlan.preview)
    setFloorPlan(null)
    setGenerations([])
    setCurrentIndex(-1)
    setPascalScene(null)
    setViewMode('2d')
  }

  // ── Floor plan interpretation ─────────────────────────────────────────

  const interpretFloorPlan = async () => {
    if (!floorPlan?.url) return
    setInterpreting(true)
    setError(null)

    try {
      const res = await fetch('/api/interpret-floorplan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ floor_plan_url: floorPlan.url }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.detail || 'Interpretation failed')
      }

      const data = await res.json()
      setPascalScene(data)
      setViewMode('3d')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Interpretation failed')
    } finally {
      setInterpreting(false)
    }
  }

  // ── Generation ────────────────────────────────────────────────────────

  const generateTopdown = async () => {
    if (!floorPlan?.url || !stylePrompt.trim()) return
    setGenerating(true)
    setError(null)

    try {
      const res = await fetch('/api/generate-floorplan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          floor_plan_url: floorPlan.url,
          prompt: stylePrompt.trim(),
          view_type: 'topdown',
          model,
        }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.detail || 'Generation failed')
      }

      const data = await res.json()
      const gen: Generation = {
        id: crypto.randomUUID(),
        type: 'topdown',
        imageUrl: data.image_url,
        prompt: stylePrompt.trim(),
      }
      setGenerations((prev) => {
        const next = [...prev, gen]
        setCurrentIndex(next.length - 1)
        return next
      })
      setViewMode('2d')
      setZoom(1)
      setPan({ x: 0, y: 0 })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Generation failed')
    } finally {
      setGenerating(false)
    }
  }

  // ── Canvas interactions ───────────────────────────────────────────────

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault()
    const factor = e.deltaY > 0 ? 0.9 : 1.1
    setZoom((prev) => Math.min(Math.max(prev * factor, 0.1), 5))
  }, [])

  const handleCanvasMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return
    isPanning.current = true
    lastMouse.current = { x: e.clientX, y: e.clientY }
  }, [])

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isPanning.current) return
    const dx = e.clientX - lastMouse.current.x
    const dy = e.clientY - lastMouse.current.y
    lastMouse.current = { x: e.clientX, y: e.clientY }
    setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }))
  }, [])

  const handleCanvasMouseUp = useCallback(() => {
    isPanning.current = false
  }, [])

  const resetView = useCallback(() => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }, [])

  const goToPrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1)
      resetView()
    }
  }

  const goToNext = () => {
    if (currentIndex < generations.length - 1) {
      setCurrentIndex(currentIndex + 1)
      resetView()
    }
  }

  // ── Render ────────────────────────────────────────────────────────────

  const canvasContent = currentGen ? currentGen.imageUrl : floorPlan ? floorPlan.preview : null

  return (
    <div className="flex h-screen flex-col bg-wright-black font-sans text-wright-white select-none">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-wright-border px-8 py-5">
        <h1 className="text-2xl font-semibold tracking-tight">Wright</h1>
        <button
          onClick={() => {
            const scene = createTestScene()
            console.log('[demo] Loading test scene:', scene)
            setPascalScene(scene)
            setViewMode('3d')
          }}
          className="rounded-lg bg-wright-surface px-4 py-2 text-xs font-medium text-wright-gray ring-1 ring-wright-border transition-colors hover:text-wright-accent hover:ring-wright-accent"
        >
          Demo 3D
        </button>
      </header>

      {/* Two-panel layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left — Floor Plan + Controls */}
        <aside className="flex w-96 shrink-0 flex-col border-r border-wright-border">
          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
            {/* Your Space */}
            <section>
              <span className="text-sm font-medium uppercase tracking-widest text-wright-gray">
                Your Space
              </span>

              {floorPlan ? (
                <div className="group relative mt-3 overflow-hidden rounded-xl bg-wright-surface">
                  <img
                    src={floorPlan.preview}
                    alt="Floor plan"
                    className="w-full object-contain"
                  />
                  {!floorPlan.url && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                      <div className="h-5 w-5 animate-spin rounded-full border-2 border-wright-accent border-t-transparent" />
                    </div>
                  )}
                  <button
                    onClick={removeFloorPlan}
                    className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-sm text-white opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    &times;
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => fileInputRef.current?.click()}
                  onDrop={handleDrop}
                  onDragOver={(e) => e.preventDefault()}
                  className="mt-3 flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-wright-border py-10 text-sm text-wright-gray transition-colors hover:border-wright-accent hover:text-wright-accent"
                >
                  <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                  </svg>
                  Upload floor plan
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
            </section>

            {/* Interpret button — creates 3D model from floor plan */}
            {floorPlanReady && (
              <button
                onClick={interpretFloorPlan}
                disabled={interpreting}
                className="w-full rounded-xl bg-wright-surface py-4 text-sm font-medium text-wright-white ring-1 ring-wright-border transition-all hover:ring-wright-accent disabled:opacity-30"
              >
                {interpreting ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-wright-accent border-t-transparent" />
                    Interpreting...
                  </span>
                ) : pascalScene ? (
                  'Re-interpret Floor Plan'
                ) : (
                  'Interpret Floor Plan'
                )}
              </button>
            )}

            {/* Model */}
            <section>
              <span className="text-sm font-medium uppercase tracking-widest text-wright-gray">
                Model
              </span>
              <div className="mt-3 flex rounded-xl bg-wright-surface p-1 ring-1 ring-wright-border">
                {([['flux-canny', 'FLUX Canny'], ['nano-banana', 'Nano Banana']] as const).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setModel(id)}
                    className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      model === id
                        ? 'bg-wright-accent text-wright-black'
                        : 'text-wright-gray hover:text-wright-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>

            {/* Style Direction */}
            <section>
              <span className="text-sm font-medium uppercase tracking-widest text-wright-gray">
                Style Direction
              </span>
              <input
                type="text"
                value={stylePrompt}
                onChange={(e) => setStylePrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    generateTopdown()
                  }
                }}
                placeholder="e.g. warm Scandinavian, industrial loft"
                disabled={generating}
                className="mt-3 w-full rounded-xl bg-wright-surface px-4 py-3 text-sm text-wright-white placeholder-wright-gray outline-none ring-1 ring-wright-border transition-all focus:ring-wright-accent disabled:opacity-50"
              />
            </section>

            {/* Render button */}
            <button
              onClick={generateTopdown}
              disabled={generating || !floorPlanReady || !stylePrompt.trim()}
              className="w-full rounded-xl bg-wright-accent py-4 text-sm font-medium text-wright-black transition-opacity hover:opacity-90 disabled:opacity-30"
            >
              {generating ? 'Rendering...' : 'Render'}
            </button>

            {/* Generation history */}
            {generations.length > 0 && (
              <section>
                <span className="text-sm font-medium uppercase tracking-widest text-wright-gray">
                  Generations
                </span>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {generations.map((gen, i) => (
                    <button
                      key={gen.id}
                      onClick={() => {
                        setCurrentIndex(i)
                        setViewMode('2d')
                        resetView()
                      }}
                      className={`relative overflow-hidden rounded-lg ring-2 transition-all ${
                        i === currentIndex && viewMode === '2d'
                          ? 'ring-wright-accent'
                          : 'ring-transparent hover:ring-wright-border'
                      }`}
                    >
                      <img
                        src={gen.imageUrl}
                        alt=""
                        className="aspect-square w-full object-cover"
                      />
                      <span className="absolute bottom-0 left-0 right-0 bg-black/60 px-1 py-0.5 text-[10px] text-wright-gray">
                        {gen.type === 'topdown' ? 'Top-down' : gen.roomName}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </aside>

        {/* Right — Canvas (2D image viewer or 3D Pascal viewer) */}
        {viewMode === '3d' && pascalScene ? (
          <main className="relative flex-1 overflow-hidden bg-wright-surface/30">
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-wright-accent border-t-transparent" />
                </div>
              }
            >
              <PascalViewer scene={pascalScene} />
              <ViewerToolbar />
            </Suspense>

            {/* View mode toggle */}
            <div className="absolute top-4 right-4 z-10 flex rounded-lg bg-wright-surface/90 p-0.5 ring-1 ring-wright-border backdrop-blur-sm">
              <button
                onClick={() => setViewMode('3d')}
                className="rounded-md px-2.5 py-1.5 text-xs font-medium bg-wright-accent text-wright-black"
              >
                3D
              </button>
              <button
                onClick={() => setViewMode('2d')}
                className="rounded-md px-2.5 py-1.5 text-xs font-medium text-wright-gray hover:text-wright-white"
              >
                2D
              </button>
            </div>

            {error && (
              <div className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-xl bg-red-900/30 px-5 py-3 text-base text-red-400">
                {error}
              </div>
            )}
          </main>
        ) : (
          <main
            className="relative flex flex-1 items-center justify-center overflow-hidden bg-wright-surface/30"
            onWheel={handleWheel}
            onMouseDown={handleCanvasMouseDown}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
            onMouseLeave={handleCanvasMouseUp}
            onDoubleClick={resetView}
            style={{
              cursor: isPanning.current ? 'grabbing' : canvasContent ? 'grab' : 'default',
            }}
          >
            {generating ? (
              <div className="flex flex-col items-center gap-5">
                <div className="h-10 w-10 animate-spin rounded-full border-2 border-wright-accent border-t-transparent" />
                <span className="text-base text-wright-gray">Rendering...</span>
              </div>
            ) : canvasContent ? (
              <>
                <img
                  src={canvasContent}
                  alt={currentGen ? 'Generated render' : 'Floor plan'}
                  className="pointer-events-none max-h-[85%] max-w-[85%] rounded-xl object-contain"
                  draggable={false}
                  style={{
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    transition: isPanning.current ? 'none' : 'transform 0.15s ease-out',
                  }}
                />

                {generations.length > 1 && (
                  <>
                    <button
                      onClick={goToPrev}
                      disabled={currentIndex === 0}
                      className="absolute left-4 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-lg text-white backdrop-blur-sm transition-opacity hover:bg-black/70 disabled:opacity-20"
                    >
                      &#8249;
                    </button>
                    <button
                      onClick={goToNext}
                      disabled={currentIndex === generations.length - 1}
                      className="absolute right-4 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-lg text-white backdrop-blur-sm transition-opacity hover:bg-black/70 disabled:opacity-20"
                    >
                      &#8250;
                    </button>
                  </>
                )}

                {generations.length > 1 && currentGen && (
                  <div className="absolute top-4 right-14 flex items-center gap-2 rounded-full bg-black/50 px-3 py-1 text-xs text-wright-gray backdrop-blur-sm">
                    <span className="text-wright-accent">
                      {currentGen.type === 'topdown' ? 'Top-down' : currentGen.roomName}
                    </span>
                    <span>{currentIndex + 1} / {generations.length}</span>
                  </div>
                )}

                {zoom !== 1 && (
                  <div className="absolute top-4 left-4 rounded-full bg-black/50 px-3 py-1 text-xs text-wright-gray backdrop-blur-sm">
                    {Math.round(zoom * 100)}%
                  </div>
                )}

                {currentGen && (
                  <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-xl bg-black/50 px-4 py-2 text-xs text-wright-gray backdrop-blur-sm">
                    &ldquo;{currentGen.prompt}&rdquo;
                  </div>
                )}
              </>
            ) : (
              <p className="text-base text-wright-gray">
                Upload a floor plan to begin
              </p>
            )}

            {/* View mode toggle — only if we have a 3D scene to switch to */}
            {pascalScene && (
              <div className="absolute top-4 right-4 z-10 flex rounded-lg bg-wright-surface/90 p-0.5 ring-1 ring-wright-border backdrop-blur-sm">
                <button
                  onClick={() => setViewMode('3d')}
                  className="rounded-md px-2.5 py-1.5 text-xs font-medium text-wright-gray hover:text-wright-white"
                >
                  3D
                </button>
                <button
                  onClick={() => setViewMode('2d')}
                  className="rounded-md px-2.5 py-1.5 text-xs font-medium bg-wright-accent text-wright-black"
                >
                  2D
                </button>
              </div>
            )}

            {error && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-xl bg-red-900/30 px-5 py-3 text-base text-red-400">
                {error}
              </div>
            )}
          </main>
        )}
      </div>
    </div>
  )
}

export default App
