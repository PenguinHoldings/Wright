'use client'

import type { Plan } from '@wright/engine'

/**
 * While the apartment is being built: its own plan draws itself room by room, with a line saying
 * what is happening. It fades out over the 3D once there is something to look at (`hidden`).
 */
export default function StageLoading({ plan, label, hidden = false }: { plan: Plan | null; label: string; hidden?: boolean }) {
  const rooms = plan?.rooms ?? []
  const x0 = Math.min(...rooms.map((r) => r.x)), y0 = Math.min(...rooms.map((r) => r.y))
  const x1 = Math.max(...rooms.map((r) => r.x + r.w)), y1 = Math.max(...rooms.map((r) => r.y + r.h))
  const pad = 0.3
  return (
    <div
      data-testid="stage-loading"
      data-hidden={hidden}
      aria-hidden={hidden}
      className={`absolute inset-0 grid place-items-center bg-ground transition-opacity duration-500 ${hidden ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
    >
      <div className="flex w-full max-w-[300px] flex-col items-center px-6">
        {rooms.length > 0 && (
          // The plan as drawn: north up (plan y grows northwards, the screen's grows down).
          <svg viewBox={`${x0 - pad} ${-(y1 + pad)} ${x1 - x0 + pad * 2} ${y1 - y0 + pad * 2}`} className="h-auto max-h-[38dvh] w-full text-ink-soft" role="img" aria-label={plan?.name}>
            {rooms.map((r, i) => (
              <rect
                key={r.id} x={r.x} y={-(r.y + r.h)} width={r.w} height={r.h} pathLength={1}
                fill="none" stroke="currentColor" strokeWidth={0.06} strokeLinejoin="round"
                className="pen-draw" style={{ animationDelay: `${i * 110}ms` }}
              />
            ))}
          </svg>
        )}
        <p data-testid="stage-loading-label" className="mt-6 text-[13.5px] font-medium text-ink">{label}</p>
        <div className="mt-3 h-[3px] w-40 overflow-hidden rounded-full bg-inset"><div className="loading-slide h-full w-1/3 rounded-full bg-ink/70" /></div>
      </div>
    </div>
  )
}
