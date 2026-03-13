import { useState, useRef, useCallback } from 'react'

interface ReferenceImage {
  id: string
  preview: string
  url: string | null
}

interface Generation {
  id: string
  imageUrl: string
  prompt: string
  referenceUrls: string[]
}

type Provider = 'fal' | 'google'

function App() {
  const [references, setReferences] = useState<ReferenceImage[]>([])
  const [prompt, setPrompt] = useState('')
  const [provider, setProvider] = useState<Provider>('google')
  const [generations, setGenerations] = useState<Generation[]>([])
  const [currentIndex, setCurrentIndex] = useState(-1)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)
  const [infoOpen, setInfoOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Canvas pan/zoom
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const isPanning = useRef(false)
  const lastMouse = useRef({ x: 0, y: 0 })

  const currentGen = currentIndex >= 0 ? generations[currentIndex] : null

  const uploadReference = useCallback(async (file: File) => {
    const id = crypto.randomUUID()
    const preview = URL.createObjectURL(file)
    setReferences((prev) => [...prev, { id, preview, url: null }])

    const formData = new FormData()
    formData.append('file', file)

    try {
      const res = await fetch('/api/upload', { method: 'POST', body: formData })
      const data = await res.json()
      setReferences((prev) =>
        prev.map((ref) => (ref.id === id ? { ...ref, url: data.url } : ref)),
      )
    } catch {
      setReferences((prev) => prev.filter((ref) => ref.id !== id))
    }
  }, [])

  const handleFiles = useCallback(
    (files: FileList | null) => {
      if (!files) return
      Array.from(files).forEach(uploadReference)
    },
    [uploadReference],
  )

  const removeReference = (id: string) => {
    setReferences((prev) => {
      const ref = prev.find((r) => r.id === id)
      if (ref) URL.revokeObjectURL(ref.preview)
      return prev.filter((r) => r.id !== id)
    })
  }

  const generate = async () => {
    if (!prompt.trim()) return
    setGenerating(true)
    setError(null)

    try {
      const referenceUrls = references
        .map((r) => r.url)
        .filter((url): url is string => url !== null)

      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          reference_image_urls: referenceUrls,
          provider,
        }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.detail || 'Generation failed')
      }

      const data = await res.json()
      const gen: Generation = {
        id: crypto.randomUUID(),
        imageUrl: data.image_url,
        prompt: prompt.trim(),
        referenceUrls,
      }
      setGenerations((prev) => [...prev, gen])
      setCurrentIndex((prev) => prev + 1 + (generations.length - (prev + 1)))
      // Simpler: set to end
      setCurrentIndex(generations.length) // will be the index of the newly pushed item
      setZoom(1)
      setPan({ x: 0, y: 0 })
      setInfoOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Generation failed')
    } finally {
      setGenerating(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      generate()
    }
  }

  // Canvas interactions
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
      setInfoOpen(false)
    }
  }

  const goToNext = () => {
    if (currentIndex < generations.length - 1) {
      setCurrentIndex(currentIndex + 1)
      resetView()
      setInfoOpen(false)
    }
  }

  const readyRefs = references.filter((r) => r.url !== null).length

  return (
    <div className="flex h-screen flex-col bg-wright-black font-sans text-wright-white select-none">
      {/* Header */}
      <header className="flex items-center border-b border-wright-border px-8 py-5">
        <h1 className="text-2xl font-semibold tracking-tight">Wright</h1>
      </header>

      {/* Two-panel layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left — References (wider) */}
        <aside className="flex w-96 shrink-0 flex-col border-r border-wright-border">
          <div className="px-6 py-4">
            <span className="text-sm font-medium uppercase tracking-widest text-wright-gray">
              References
            </span>
          </div>

          <div className="flex-1 overflow-y-auto px-6 pb-6">
            <div className="grid grid-cols-2 gap-3">
              {references.map((ref) => (
                <div
                  key={ref.id}
                  className="group relative aspect-square cursor-pointer overflow-hidden rounded-xl bg-wright-surface"
                  onClick={() => ref.url && setLightboxSrc(ref.preview)}
                >
                  <img
                    src={ref.preview}
                    alt=""
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  {!ref.url && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                      <div className="h-5 w-5 animate-spin rounded-full border-2 border-wright-accent border-t-transparent" />
                    </div>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      removeReference(ref.id)
                    }}
                    className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-sm text-white opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    &times;
                  </button>
                </div>
              ))}
            </div>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-wright-border py-5 text-sm text-wright-gray transition-colors hover:border-wright-accent hover:text-wright-accent"
            >
              + Add references
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
          </div>
        </aside>

        {/* Right — Canvas */}
        <main
          className="relative flex flex-1 items-center justify-center overflow-hidden bg-wright-surface/30"
          onWheel={handleWheel}
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onMouseUp={handleCanvasMouseUp}
          onMouseLeave={handleCanvasMouseUp}
          onDoubleClick={resetView}
          style={{ cursor: isPanning.current ? 'grabbing' : currentGen ? 'grab' : 'default' }}
        >
          {generating ? (
            <div className="flex flex-col items-center gap-5">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-wright-accent border-t-transparent" />
              <span className="text-base text-wright-gray">Generating...</span>
            </div>
          ) : currentGen ? (
            <>
              {/* Zoomable/pannable image */}
              <img
                src={currentGen.imageUrl}
                alt="Generated interior"
                className="pointer-events-none max-h-[85%] max-w-[85%] rounded-xl object-contain"
                draggable={false}
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transition: isPanning.current ? 'none' : 'transform 0.15s ease-out',
                }}
              />

              {/* Navigation arrows */}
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

              {/* Counter */}
              {generations.length > 1 && (
                <div className="absolute top-4 right-4 rounded-full bg-black/50 px-3 py-1 text-xs text-wright-gray backdrop-blur-sm">
                  {currentIndex + 1} / {generations.length}
                </div>
              )}

              {/* Zoom indicator */}
              {zoom !== 1 && (
                <div className="absolute top-4 left-4 rounded-full bg-black/50 px-3 py-1 text-xs text-wright-gray backdrop-blur-sm">
                  {Math.round(zoom * 100)}%
                </div>
              )}

              {/* Info toggle + panel */}
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center">
                {infoOpen && (
                  <div className="mb-2 w-96 rounded-xl bg-black/70 p-4 backdrop-blur-md">
                    <p className="text-sm text-wright-white leading-relaxed">
                      &ldquo;{currentGen.prompt}&rdquo;
                    </p>
                    {currentGen.referenceUrls.length > 0 && (
                      <div className="mt-3 flex gap-2">
                        {currentGen.referenceUrls.map((url, i) => (
                          <img
                            key={i}
                            src={url}
                            alt=""
                            className="h-10 w-10 rounded-lg object-cover"
                          />
                        ))}
                        <span className="self-center text-xs text-wright-gray">
                          {currentGen.referenceUrls.length} ref{currentGen.referenceUrls.length > 1 ? 's' : ''}
                        </span>
                      </div>
                    )}
                  </div>
                )}
                <button
                  onClick={() => setInfoOpen(!infoOpen)}
                  className="flex h-7 w-12 items-center justify-center rounded-full bg-black/50 text-wright-gray backdrop-blur-sm transition-colors hover:text-wright-white"
                >
                  <svg
                    className={`h-4 w-4 transition-transform ${infoOpen ? 'rotate-180' : ''}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
                  </svg>
                </button>
              </div>
            </>
          ) : (
            <p className="text-base text-wright-gray">
              {references.length > 0
                ? 'Describe your space and generate'
                : 'Upload references and describe your space'}
            </p>
          )}

          {error && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-xl bg-red-900/30 px-5 py-3 text-base text-red-400">
              {error}
            </div>
          )}
        </main>
      </div>

      {/* Bottom prompt bar */}
      <div className="border-t border-wright-border px-8 py-5">
        <div className="mx-auto flex max-w-4xl items-center gap-4">
          {/* Provider toggle */}
          <div className="flex shrink-0 rounded-xl bg-wright-surface p-1 ring-1 ring-wright-border">
            {(['google', 'fal'] as Provider[]).map((p) => (
              <button
                key={p}
                onClick={() => setProvider(p)}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  provider === p
                    ? 'bg-wright-accent text-wright-black'
                    : 'text-wright-gray hover:text-wright-white'
                }`}
              >
                {p === 'google' ? 'Imagen' : 'FLUX'}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Describe your space..."
            disabled={generating}
            className="flex-1 rounded-xl bg-wright-surface px-5 py-4 text-base text-wright-white placeholder-wright-gray outline-none ring-1 ring-wright-border transition-all focus:ring-wright-accent disabled:opacity-50"
          />
          <button
            onClick={generate}
            disabled={generating || !prompt.trim()}
            className="rounded-xl bg-wright-accent px-7 py-4 text-base font-medium text-wright-black transition-opacity hover:opacity-90 disabled:opacity-30"
          >
            {generating
              ? 'Generating...'
              : readyRefs > 0
                ? `Generate (${readyRefs} ref${readyRefs > 1 ? 's' : ''})`
                : 'Generate'}
          </button>
        </div>
      </div>

      {/* Lightbox */}
      {lightboxSrc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
          onClick={() => setLightboxSrc(null)}
        >
          <img
            src={lightboxSrc}
            alt=""
            className="max-h-[90vh] max-w-[90vw] rounded-2xl object-contain"
          />
          <button
            className="absolute top-6 right-6 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-lg text-white transition-opacity hover:bg-black/80"
            onClick={() => setLightboxSrc(null)}
          >
            &times;
          </button>
        </div>
      )}
    </div>
  )
}

export default App
