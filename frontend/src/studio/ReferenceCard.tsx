/**
 * Reference — a single editorial card on the Studio canvas. The composition is
 * deliberately spare: the image is the work, the caption is a small considered note
 * underneath, like an architecture monograph plate. No frames, no polaroids, no colored
 * tags — restraint is the look. Drag to reposition; a single hairline accent appears
 * under the type tag on hover as the only point of intentional gold.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReferenceCard as Card, ReferenceKind } from './board-store'
import { useBoard } from './board-store'

const KIND_TAG: Record<ReferenceKind, string> = {
  object: 'OBJECT',
  source: 'SOURCE',
  mood: 'MOOD',
  material: 'MATERIAL',
  spatial: 'SPATIAL',
  unknown: 'REFERENCE',
}

export default function ReferenceCard({ card }: { card: Card }) {
  const move = useBoard((s) => s.move)
  const dragRef = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [imageOk, setImageOk] = useState(true)

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { x: e.clientX - card.x, y: e.clientY - card.y, moved: false }
    setDragging(true)
  }, [card.x, card.y])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragRef.current) return
    dragRef.current.moved = true
    move(card.id, e.clientX - dragRef.current.x, e.clientY - dragRef.current.y)
  }, [card.id, move])

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    e.currentTarget.releasePointerCapture(e.pointerId)
    dragRef.current = null
    setDragging(false)
  }, [])

  // Subtle entrance animation only the first time we render this card (i.e. when it
  // hasn't yet finished its handwriting animation in the previous design — we reuse
  // that flag as "this card is fresh"). Doesn't replay on re-renders.
  const [entered, setEntered] = useState(false)
  useEffect(() => { setEntered(true) }, [])

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className={`wright-card group absolute select-none touch-none ${entered ? '' : 'wright-card-in'}`}
      style={{
        left: card.x,
        top: card.y,
        width: card.width,
        cursor: dragging ? 'grabbing' : 'grab',
        zIndex: dragging ? 50 : 1,
      }}
    >
      {/* The image */}
      <div
        className="overflow-hidden bg-wright-surface"
        style={{
          boxShadow: dragging
            ? '0 12px 36px -10px rgba(0, 0, 0, 0.85), 0 2px 6px -2px rgba(0, 0, 0, 0.5)'
            : '0 6px 24px -10px rgba(0, 0, 0, 0.7), 0 1px 3px -1px rgba(0, 0, 0, 0.4)',
        }}
      >
        {imageOk ? (
          <img
            src={card.src}
            alt=""
            draggable={false}
            onError={() => setImageOk(false)}
            className="block w-full select-none object-cover"
            style={{ aspectRatio: '4 / 5' }}
          />
        ) : (
          <PlaceholderImage kind={card.kind} />
        )}
      </div>

      {/* Editorial caption */}
      <div className="mt-3 pl-px">
        <div className="wright-card-tag font-mono text-[9.5px] uppercase tracking-[0.18em] text-wright-mute transition-colors group-hover:text-wright-accent">
          {KIND_TAG[card.kind]}
        </div>
        <div className="mt-1 font-display text-[13.5px] leading-snug text-wright-white/85" style={{ fontVariationSettings: '"opsz" 12, "wght" 380' }}>
          {card.note || ' '}
        </div>
      </div>
    </div>
  )
}

/** Image-failed fallback. Uses the type-kind to suggest a tonal block instead of a
 *  broken-image icon — the layout never collapses even when a real ref is missing. */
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
