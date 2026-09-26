import { planGeometry, type Plan } from '@wright/engine'

/** A clean architectural line drawing of a plan, straight from the engine's geometry. */
export default function PlanDrawing({ plan, className = '', labels = true, highlight }: { plan: Plan; className?: string; labels?: boolean; highlight?: string }) {
  const { walls, openings } = planGeometry(plan)
  const xs = plan.rooms.flatMap((r) => [r.x, r.x + r.w])
  const ys = plan.rooms.flatMap((r) => [r.y, r.y + r.h])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const pad = 0.4
  const W = x1 - x0 + pad * 2
  const H = y1 - y0 + pad * 2
  // SVG y grows downward; plan y grows north.
  const X = (x: number) => x - x0 + pad
  const Y = (y: number) => y1 - y + pad
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} role="img" aria-label={`${plan.name} floor plan`}>
      {plan.rooms.map((r) => (
        <rect key={r.id} x={X(r.x)} y={Y(r.y + r.h)} width={r.w} height={r.h} fill={highlight === r.id ? 'var(--color-inset)' : 'transparent'} />
      ))}
      {walls.map((w) => (
        <line key={w.id} x1={X(w.start[0])} y1={Y(w.start[1])} x2={X(w.end[0])} y2={Y(w.end[1])} stroke="var(--color-ink)" strokeWidth={w.exterior ? 0.16 : 0.08} strokeLinecap="square" />
      ))}
      {openings.map((o) => {
        const wall = walls.find((w) => w.id === o.wallId)!
        const horizontal = wall.start[1] === wall.end[1]
        const [cx, cy] = [X(o.at[0]), Y(o.at[1])]
        const half = o.width / 2
        return (
          <line key={o.id} x1={horizontal ? cx - half : cx} y1={horizontal ? cy : cy - half} x2={horizontal ? cx + half : cx} y2={horizontal ? cy : cy + half}
            stroke={o.type === 'window' ? 'var(--color-mute)' : 'var(--color-panel)'} strokeWidth={o.type === 'window' ? 0.1 : 0.2} />
        )
      })}
      {labels && plan.rooms.filter((r) => r.w * r.h >= 6).map((r) => (
        <text key={r.id} x={X(r.x + r.w / 2)} y={Y(r.y + r.h / 2)} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(0.42, r.w / 7)} fill="var(--color-ink-soft)" fontFamily="var(--font-sans)">
          {r.name.replace('Master bedroom', 'Master').replace('Family living', 'Living')}
        </text>
      ))}
    </svg>
  )
}
