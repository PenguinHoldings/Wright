/**
 * The plan as a drawing you can tap: rooms, walls, doors and windows. Shared by the AutoCAD
 * review and the drawing screen, which adds its own dragging through the pointer callbacks.
 */
import { useMemo, type PointerEvent, type ReactNode, type Ref } from 'react'
import type { Vec2 } from '../scene/types'
import { dist, labelPoint, lerp, polygonArea, type Plan, type PlanOpening, type PlanWall } from './plan'
import type { Selection, View } from './view'

interface Props {
  plan: Plan
  view: View
  selection: Selection
  onSelect: (s: Selection) => void
  onRoomPointerDown?: (e: PointerEvent, roomId: string) => void
  onPointerMove?: (e: PointerEvent) => void
  onPointerUp?: (e: PointerEvent) => void
  svgRef?: Ref<SVGSVGElement>
  /** Rooms that need attention: their names are drawn in brass. */
  flagged?: Set<string>
  children?: ReactNode
}

export default function PlanCanvas({ plan, view, selection, onSelect, onRoomPointerDown, onPointerMove, onPointerUp, svgRef, flagged, children }: Props) {
  // Sizes that should look the same on any plan are a share of the view, not metres.
  const u = Math.max(view.w, view.h) / 100
  const labels = useMemo(() => new Map(plan.rooms.map((r) => [r.id, labelPoint(r.polygon)])), [plan.rooms])
  const on = (kind: 'room' | 'wall' | 'opening', id: string) => selection?.kind === kind && selection.id === id

  return (
    <svg
      ref={svgRef}
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      className="block h-full w-full touch-none select-none"
      role="group"
      aria-label="Floor plan"
      onPointerDown={() => onSelect(null)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <defs>
        <pattern id="plan-grid" width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M 1 0 L 0 0 0 1" fill="none" stroke="var(--color-line)" strokeWidth={u * 0.08} />
        </pattern>
      </defs>
      <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="url(#plan-grid)" />

      {plan.rooms.map((r) => {
        const [lx, ly] = labels.get(r.id)!
        const wide = widthAt(r.polygon, [lx, ly])
        const size = Math.min(u * 2.6, (wide * 1.55) / Math.max(5, r.name.length))
        return (
          <g
            key={r.id}
            data-testid={`plan-room-${r.id}`}
            onPointerDown={(e) => {
              e.stopPropagation()
              onSelect({ kind: 'room', id: r.id })
              onRoomPointerDown?.(e, r.id)
            }}
            className={onRoomPointerDown ? 'cursor-move' : 'cursor-pointer'}
          >
            <polygon
              points={r.polygon.map(([x, y]) => `${x},${-y}`).join(' ')}
              fill={on('room', r.id) ? 'var(--color-gold-wash)' : 'var(--color-panel)'}
            />
            <text x={lx} y={-ly} textAnchor="middle" fontSize={size} fill={flagged?.has(r.id) ? 'var(--color-brass)' : 'var(--color-ink)'} className="pointer-events-none font-medium">{r.name}</text>
            <text x={lx} y={-ly + u * 2.6} textAnchor="middle" fontSize={Math.min(u * 2, wide / 5)} fill="var(--color-mute)" className="pointer-events-none font-data">
              {polygonArea(r.polygon).toFixed(1)} m²
            </text>
          </g>
        )
      })}

      {plan.walls.map((w) => (
        <g key={w.id} data-testid={`plan-wall-${w.id}`} onPointerDown={(e) => { e.stopPropagation(); onSelect({ kind: 'wall', id: w.id }) }} className="cursor-pointer">
          <WallLine wall={w} color={on('wall', w.id) ? 'var(--color-brass)' : 'var(--color-ink)'} width={w.exterior ? 0.2 : 0.12} />
          <WallLine wall={w} color="transparent" width={Math.max(0.3, u * 3)} />
        </g>
      ))}

      {plan.openings.map((o) => {
        const wall = plan.walls.find((w) => w.id === o.wallId)
        if (!wall) return null
        return (
          <g key={o.id} data-testid={`plan-opening-${o.id}`} onPointerDown={(e) => { e.stopPropagation(); onSelect({ kind: 'opening', id: o.id }) }} className="cursor-pointer">
            <Opening wall={wall} opening={o} selected={on('opening', o.id)} />
            <OpeningHit wall={wall} opening={o} width={Math.max(0.4, u * 4)} />
          </g>
        )
      })}
      {children}
    </svg>
  )
}

/** How wide a label centred on this point can be before it leaves the room. */
function widthAt(polygon: Vec2[], [x, y]: Vec2): number {
  let half = Infinity
  polygon.forEach((p, i) => {
    const q = polygon[(i + 1) % polygon.length]
    if ((p[1] > y) !== (q[1] > y)) half = Math.min(half, Math.abs(p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]) - x))
  })
  return Number.isFinite(half) ? half * 2 : 1
}

function WallLine({ wall, color, width }: { wall: PlanWall; color: string; width: number }) {
  return <line x1={wall.a[0]} y1={-wall.a[1]} x2={wall.b[0]} y2={-wall.b[1]} stroke={color} strokeWidth={width} strokeLinecap="square" />
}

function ends(wall: PlanWall, o: PlanOpening): [Vec2, Vec2] {
  const half = o.width / 2 / dist(wall.a, wall.b)
  return [lerp(wall.a, wall.b, o.position - half), lerp(wall.a, wall.b, o.position + half)]
}

function OpeningHit({ wall, opening, width }: { wall: PlanWall; opening: PlanOpening; width: number }) {
  const [p, q] = ends(wall, opening)
  return <line x1={p[0]} y1={-p[1]} x2={q[0]} y2={-q[1]} stroke="transparent" strokeWidth={width} />
}

/** Drawn the way a plan draws them: a gap with a swung leaf, a gap with glass, or just a gap. */
function Opening({ wall, opening: o, selected }: { wall: PlanWall; opening: PlanOpening; selected: boolean }) {
  const [p, q] = ends(wall, o)
  const w = dist(p, q)
  const color = selected || o.guessed ? 'var(--color-brass)' : 'var(--color-ink)'
  const n: Vec2 = [-(q[1] - p[1]) / w, (q[0] - p[0]) / w]
  const thick = wall.exterior ? 0.2 : 0.12
  const leaf: Vec2 = [p[0] + n[0] * w, p[1] + n[1] * w]
  return (
    <>
      <line x1={p[0]} y1={-p[1]} x2={q[0]} y2={-q[1]} stroke={selected ? 'var(--color-gold-wash)' : 'var(--color-panel)'} strokeWidth={thick + 0.04} />
      {o.type === 'window' && [-1, 0, 1].map((k) => (
        <line key={k} x1={p[0] + n[0] * k * thick * 0.42} y1={-(p[1] + n[1] * k * thick * 0.42)} x2={q[0] + n[0] * k * thick * 0.42} y2={-(q[1] + n[1] * k * thick * 0.42)} stroke={color} strokeWidth={0.03} />
      ))}
      {o.type === 'door' && w <= 1.3 && (
        <path d={`M ${p[0]} ${-p[1]} L ${leaf[0]} ${-leaf[1]} A ${w} ${w} 0 0 1 ${q[0]} ${-q[1]}`} fill="none" stroke={color} strokeWidth={0.035} />
      )}
      {o.type === 'door' && w > 1.3 && <line x1={p[0]} y1={-p[1]} x2={q[0]} y2={-q[1]} stroke={color} strokeWidth={0.05} />}
      {o.type === 'open' && <line x1={p[0]} y1={-p[1]} x2={q[0]} y2={-q[1]} stroke={color} strokeWidth={0.03} strokeDasharray="0.12 0.1" />}
    </>
  )
}
