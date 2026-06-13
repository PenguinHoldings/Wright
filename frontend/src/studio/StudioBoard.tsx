/**
 * StudioBoard — the canvas. A drafting-paper grid + soft vignette gives architectural
 * depth without competing with the references. References sit in editorial composition,
 * not glued to a corkboard. Drop image files anywhere to add; a hairline accent border
 * appears while dragging.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useBoard } from './board-store'
import { extractFromFilename } from './extract'
import { seedSallysBoard } from './seed'
import ReferenceCard from './ReferenceCard'

export default function StudioBoard() {
  const cards = useBoard((s) => s.cards)
  const selectedIds = useBoard((s) => s.selectedIds)
  const add = useBoard((s) => s.add)
  const clearSelection = useBoard((s) => s.clearSelection)
  const removeMany = useBoard((s) => s.removeMany)
  const setBounds = useBoard((s) => s.setBounds)
  const canvasRef = useRef<HTMLDivElement>(null)
  const [dragOverActive, setDragOverActive] = useState(false)

  // The canvas is toroidal: cards pushed past one edge re-emerge on the opposite
  // edge. The store needs the live viewport size to compute the wrap; a
  // ResizeObserver keeps it in sync without a manual broadcast.
  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const apply = () => setBounds(el.clientWidth, el.clientHeight)
    apply()
    const obs = new ResizeObserver(apply)
    obs.observe(el)
    return () => obs.disconnect()
  }, [setBounds])

  // First-visit demo seed. Skipped if the user has already placed anything.
  useEffect(() => {
    if (cards.length === 0) seedSallysBoard()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Delete/Backspace removes the current selection. Ignored while typing in any
  // input/textarea/contenteditable so note editing isn't hijacked.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      const t = e.target as HTMLElement | null
      const tag = t?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || t?.isContentEditable) return
      if (selectedIds.length === 0) return
      e.preventDefault()
      removeMany(selectedIds)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedIds, removeMany])

  // Click on empty canvas clears selection. We compare target to currentTarget so
  // clicks on cards (which stop propagation via their own handlers) don't dismiss.
  const onCanvasPointerDown = useCallback((e: React.PointerEvent) => {
    if (e.target === e.currentTarget) clearSelection()
  }, [clearSelection])

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOverActive(false)
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'))
    const rect = canvasRef.current?.getBoundingClientRect()
    const baseX = e.clientX - (rect?.left ?? 0) - 110
    const baseY = e.clientY - (rect?.top ?? 0) - 130
    files.forEach((file, i) => {
      const src = URL.createObjectURL(file)
      const { kind, note } = extractFromFilename(file.name)
      add({
        id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        src,
        x: baseX + i * 28,
        y: baseY + i * 22,
        rotation: 0,
        width: 220,
        kind,
        note,
      })
    })
  }, [add])

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    if (!dragOverActive) setDragOverActive(true)
  }, [dragOverActive])

  const onDragLeave = useCallback((e: React.DragEvent) => {
    // Only deactivate when leaving the canvas, not when moving over a child.
    if (e.currentTarget === e.target) setDragOverActive(false)
  }, [])

  return (
    <div
      ref={canvasRef}
      onPointerDown={onCanvasPointerDown}
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      className="wright-canvas relative h-full w-full overflow-hidden"
    >
      {/* Cards */}
      {cards.map((c) => <ReferenceCard key={c.id} card={c} />)}

      {/* Empty state — editorial, no decoration */}
      {cards.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 px-6">
          <p className="font-display text-2xl italic text-wright-white/70" style={{ fontVariationSettings: '"opsz" 36, "wght" 360' }}>
            The board is empty.
          </p>
          <p className="font-display text-sm text-wright-mute" style={{ fontVariationSettings: '"opsz" 14, "wght" 360' }}>
            Drop a reference, or press <kbd className="font-mono text-[11px] text-wright-white/80">⌘K</kbd> to search.
          </p>
        </div>
      )}

      {/* Drop indicator — appears while files hover over canvas */}
      {dragOverActive && (
        <div className="pointer-events-none fixed inset-3 z-[40] border border-dashed border-wright-accent/50">
          <div className="wright-drop-active absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-wright-accent">
              Release to add to canvas
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
