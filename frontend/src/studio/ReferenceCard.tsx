/**
 * Reference — a single editorial card on the Studio canvas. The canvas is toroidal:
 * when a card's centre crosses an edge the store wraps its position to the opposite
 * side. We render one copy and let the `warped` flag suppress the CSS position
 * transition on the wrap frame so the seam looks like a clean teleport — never two
 * visible copies of the same card.
 *
 * Interactions: pointer-down selects (+brings to front), drag repositions, shift
 * extends a multi-selection, the corner handle resizes, and the caption edits inline.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReferenceCard as Card, ReferenceKind } from './board-store'
import { useBoard } from './board-store'
import { isIndexing } from '../refs/indexer'

const KIND_TAG: Record<ReferenceKind, string> = {
  object: 'OBJECT',
  source: 'SOURCE',
  mood: 'MOOD',
  material: 'MATERIAL',
  spatial: 'SPATIAL',
  unknown: 'REFERENCE',
}

type DragMode = 'move' | 'resize' | null

interface DragState {
  mode: DragMode
  startX: number
  startY: number
  cardX: number
  cardY: number
  startW: number
  moved: boolean
}

export default function ReferenceCard({ card }: { card: Card }) {
  const move = useBoard((s) => s.move)
  const setWidth = useBoard((s) => s.setWidth)
  const select = useBoard((s) => s.select)
  const bringToFront = useBoard((s) => s.bringToFront)
  const setNote = useBoard((s) => s.setNote)
  const togglePin = useBoard((s) => s.togglePin)
  const selected = useBoard((s) => s.selectedIds.includes(card.id))

  const dragRef = useRef<DragState | null>(null)
  const [activeMode, setActiveMode] = useState<DragMode>(null)
  const [imageOk, setImageOk] = useState(true)
  const [editing, setEditing] = useState(false)
  const [draftNote, setDraftNote] = useState(card.note)
  const [entered, setEntered] = useState(false)
  // Mount-entry transition: the first paint must land un-entered, then flip — a state
  // set in a mount effect is the mechanism, not an accident.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setEntered(true) }, [])

  // Wrap suppression — when the store's wrapVersion changes the centre just crossed
  // an edge, so we kill position transitions for this frame so the seam looks
  // instantaneous. The layout effect runs synchronously before paint, so the second
  // render (with `warped: true`) lands in the same paint as the wrapped position.
  const prevWrap = useRef(card.wrapVersion ?? 0)
  const [warped, setWarped] = useState(false)
  useLayoutEffect(() => {
    const v = card.wrapVersion ?? 0
    if (v !== prevWrap.current) {
      prevWrap.current = v
      // Deliberate pre-paint re-render (see comment above) — the synchronous set is
      // exactly what makes the wrap land in the same paint.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setWarped(true)
    }
  }, [card.wrapVersion])
  useEffect(() => {
    if (!warped) return
    const id = requestAnimationFrame(() => setWarped(false))
    return () => cancelAnimationFrame(id)
  }, [warped])

  const beginDrag = useCallback((e: React.PointerEvent, mode: 'move' | 'resize') => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      cardX: card.x,
      cardY: card.y,
      startW: card.width,
      moved: false,
    }
    setActiveMode(mode)
  }, [card.x, card.y, card.width])

  const onCardPointerDown = useCallback((e: React.PointerEvent) => {
    if (editing) return
    select(card.id, e.shiftKey)
    if (!e.shiftKey) bringToFront(card.id)
    beginDrag(e, 'move')
  }, [editing, select, bringToFront, beginDrag, card.id])

  const onResizePointerDown = useCallback((e: React.PointerEvent) => {
    select(card.id, false)
    bringToFront(card.id)
    beginDrag(e, 'resize')
  }, [select, bringToFront, beginDrag, card.id])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d || !d.mode) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (!d.moved && Math.abs(dx) + Math.abs(dy) > 2) d.moved = true
    if (d.mode === 'move') move(card.id, d.cardX + dx, d.cardY + dy)
    else if (d.mode === 'resize') setWidth(card.id, d.startW + dx)
  }, [card.id, move, setWidth])

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    dragRef.current = null
    setActiveMode(null)
  }, [])

  const startEditNote = useCallback(() => {
    setDraftNote(card.note)
    setEditing(true)
  }, [card.note])

  const commitNote = useCallback(() => {
    setEditing(false)
    if (draftNote !== card.note) setNote(card.id, draftNote.trim())
  }, [draftNote, card.note, card.id, setNote])

  const cancelNote = useCallback(() => {
    setDraftNote(card.note)
    setEditing(false)
  }, [card.note])

  return (
    <CardSurface
      card={card}
      x={card.x}
      y={card.y}
      activeMode={activeMode}
      selected={selected}
      entered={entered}
      warped={warped}
      editing={editing}
      draftNote={draftNote}
      imageOk={imageOk}
      onImageError={() => setImageOk(false)}
      onCardPointerDown={onCardPointerDown}
      onResizePointerDown={onResizePointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onStartEdit={startEditNote}
      onCommitEdit={commitNote}
      onCancelEdit={cancelNote}
      onDraftChange={setDraftNote}
      onTogglePin={() => togglePin(card.id)}
    />
  )
}

interface SurfaceProps {
  card: Card
  x: number
  y: number
  activeMode: DragMode
  selected: boolean
  entered: boolean
  warped: boolean
  editing: boolean
  draftNote: string
  imageOk: boolean
  onImageError: () => void
  onCardPointerDown: (e: React.PointerEvent) => void
  onResizePointerDown: (e: React.PointerEvent) => void
  onPointerMove: (e: React.PointerEvent) => void
  onPointerUp: (e: React.PointerEvent) => void
  onStartEdit: () => void
  onCommitEdit: () => void
  onCancelEdit: () => void
  onDraftChange: (v: string) => void
  onTogglePin: () => void
}

function CardSurface({
  card, x, y, activeMode, selected, entered, warped, editing, draftNote, imageOk,
  onImageError, onCardPointerDown, onResizePointerDown, onPointerMove, onPointerUp,
  onStartEdit, onCommitEdit, onCancelEdit, onDraftChange, onTogglePin,
}: SurfaceProps) {
  const shadow = activeMode
    ? '0 12px 36px -10px rgba(0, 0, 0, 0.85), 0 2px 6px -2px rgba(0, 0, 0, 0.5)'
    : selected
      ? '0 10px 30px -10px rgba(0, 0, 0, 0.8), 0 1px 3px -1px rgba(0, 0, 0, 0.4)'
      : '0 6px 24px -10px rgba(0, 0, 0, 0.7), 0 1px 3px -1px rgba(0, 0, 0, 0.4)'

  return (
    <div
      onPointerDown={onCardPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className={`wright-card group absolute select-none touch-none ${entered ? '' : 'wright-card-in'}`}
      style={{
        left: x,
        top: y,
        width: card.width,
        cursor: activeMode === 'move' ? 'grabbing' : activeMode === 'resize' ? 'nwse-resize' : 'grab',
        zIndex: activeMode ? 1000 : (card.z ?? 1),
        outline: selected ? '1px solid rgba(181, 150, 109, 0.7)' : 'none',
        outlineOffset: selected ? '4px' : '0px',
        // Ghosts and the leader both skip position transitions — the ghosts because
        // their displacement comes entirely from card.x moving (already animated by
        // the primary instance via the leader's instant updates), the leader so it
        // stays glued to the cursor. Only pushed non-leaders ease.
        transition: activeMode || warped
          ? 'outline-color 160ms ease-out, outline-offset 160ms ease-out, box-shadow 160ms ease-out'
          : 'left 260ms cubic-bezier(0.22, 0.61, 0.36, 1), top 260ms cubic-bezier(0.22, 0.61, 0.36, 1), width 220ms cubic-bezier(0.22, 0.61, 0.36, 1), outline-color 160ms ease-out, outline-offset 160ms ease-out, box-shadow 200ms ease-out',
        willChange: activeMode ? 'left, top, width' : undefined,
      }}
    >
      {/* The image */}
      <div className="relative overflow-hidden bg-wright-surface" style={{ boxShadow: shadow }}>
        {imageOk ? (
          <img
            src={card.src}
            alt=""
            draggable={false}
            onError={onImageError}
            className="block w-full select-none object-cover"
            style={{ aspectRatio: '4 / 5' }}
          />
        ) : (
          <PlaceholderImage kind={card.kind} />
        )}

        {/* Resize handle — bottom-right corner, hairline. */}
        <div
          onPointerDown={onResizePointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className={`absolute bottom-0 right-0 h-4 w-4 cursor-nwse-resize ${
            selected || activeMode === 'resize'
              ? 'opacity-100'
              : 'opacity-0 group-hover:opacity-100'
          } transition-opacity`}
          style={{ touchAction: 'none' }}
        >
          <div className="absolute bottom-1 right-1 h-2 w-2 border-b border-r border-wright-accent/80" />
        </div>
      </div>

      {/* Editorial caption */}
      <div className="mt-3 pl-px">
        <div className="wright-card-tag flex items-baseline font-mono text-[9.5px] uppercase tracking-[0.18em] text-wright-mute transition-colors group-hover:text-wright-accent">
          {KIND_TAG[card.kind]}
          {selected && <span className="ml-2 inline-block h-px w-4 align-middle bg-wright-accent" />}
          <button
            onClick={(e) => { e.stopPropagation(); onTogglePin() }}
            onPointerDown={(e) => e.stopPropagation()}
            title={card.pinned ? 'Unpin — stop sending with every directive' : 'Pin — send with every directive'}
            className={`ml-auto tracking-[0.18em] transition-opacity ${
              card.pinned ? 'text-wright-accent opacity-100' : 'opacity-0 group-hover:opacity-100 hover:text-wright-white'
            }`}
          >
            {card.pinned ? '● PINNED' : '○ PIN'}
          </button>
        </div>
        {editing ? (
          <input
            autoFocus
            value={draftNote}
            onChange={(e) => onDraftChange(e.target.value)}
            onBlur={onCommitEdit}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); onCommitEdit() }
              else if (e.key === 'Escape') { e.preventDefault(); onCancelEdit() }
            }}
            className="mt-1 w-full bg-transparent font-display text-[13.5px] leading-snug text-wright-white outline-none border-b border-wright-accent/60"
            style={{ fontVariationSettings: '"opsz" 12, "wght" 380' }}
          />
        ) : (
          <div
            onDoubleClick={onStartEdit}
            className="mt-1 font-display text-[13.5px] leading-snug text-wright-white/85"
            style={{ fontVariationSettings: '"opsz" 12, "wght" 380' }}
            title="Double-click to edit"
          >
            {card.note || (isIndexing(card.id)
              ? <span className="animate-pulse italic text-wright-mute">reading…</span>
              : ' ')}
          </div>
        )}
      </div>
    </div>
  )
}

/** Image-failed fallback. */
function PlaceholderImage({ kind }: { kind: ReferenceKind }) {
  const tones: Record<ReferenceKind, string> = {
    object: 'from-stone-700/40 to-stone-900/60',
    source: 'from-amber-900/30 to-stone-900/70',
    mood: 'from-slate-700/40 to-slate-950/70',
    material: 'from-neutral-700/40 to-neutral-900/70',
    spatial: 'from-zinc-700/40 to-zinc-950/70',
    unknown: 'from-stone-800/40 to-stone-950/70',
  }
  return (
    <div
      className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${tones[kind]}`}
      style={{ aspectRatio: '4 / 5' }}
    >
      <span className="font-mono text-[9px] uppercase tracking-[0.22em] text-wright-mute/50">{kind}</span>
    </div>
  )
}
