'use client'

/**
 * The designer's pen: marks that look drawn, not rendered. Every stroke is a slightly wobbly path
 * seeded by its content (so it never jitters between renders) and draws itself once (`pen-draw`).
 * Used sparingly — the pen is how the designer shows they noticed something.
 */
import type { ReactNode } from 'react'

/** A small deterministic random stream from a string. */
function rng(seed: string) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296
}

const stroke = { fill: 'none', stroke: 'var(--color-sepia)', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, vectorEffect: 'non-scaling-stroke' as const }

/** An underline under inline text, drawn after `delay` ms. */
export function Underline({ children, seed, delay = 0, width = 1.6 }: { children: ReactNode; seed: string; delay?: number; width?: number }) {
  const r = rng(seed)
  const y0 = 6 + r() * 2
  const d = `M1,${y0} C${25 + r() * 10},${y0 - 2 - r() * 2} ${60 + r() * 10},${y0 + 2 + r() * 2} 99,${y0 - 1 + r() * 2}`
  return (
    <span className="relative inline">
      {children}
      <svg aria-hidden className="pointer-events-none absolute -bottom-[5px] left-0 h-[10px] w-full overflow-visible" viewBox="0 0 100 10" preserveAspectRatio="none">
        <path d={d} pathLength={1} className="pen-draw" style={{ ...stroke, strokeWidth: width, animationDelay: `${delay}ms` }} />
      </svg>
    </span>
  )
}

/** A loose loop around a block (a chip, a photo, a line of the brief). */
export function Circle({ children, seed, delay = 0, className = '' }: { children: ReactNode; seed: string; delay?: number; className?: string }) {
  const r = rng(seed)
  const j = () => (r() - 0.5) * 6
  // An ellipse that overshoots where it closes, like a hand that didn't lift in time.
  const d = `M${8 + j()},${52 + j()} C${6 + j()},${14 + j()} ${60 + j()},${2 + j()} ${88 + j()},${20 + j()} S${100 + j()},${80 + j()} ${54 + j()},${96 + j()} S${2 + j()},${78 + j()} ${14 + j()},${34 + j()} L${22 + j()},${24 + j()}`
  return (
    <span className={`relative inline-block ${className}`}>
      {children}
      <svg aria-hidden className="pointer-events-none absolute -inset-x-[7px] -inset-y-[6px] h-[calc(100%+12px)] w-[calc(100%+14px)] overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d={d} pathLength={1} className="pen-draw" style={{ ...stroke, strokeWidth: 1.5, animationDelay: `${delay}ms` }} />
      </svg>
    </span>
  )
}

/** A strike through text the person said isn't them. */
export function Strike({ children, seed, on }: { children: ReactNode; seed: string; on: boolean }) {
  const r = rng(seed)
  return (
    <span className="relative inline">
      <span className={on ? 'text-pencil' : undefined}>{children}</span>
      {on && (
        <svg aria-hidden className="pointer-events-none absolute left-0 top-1/2 h-[8px] w-full -translate-y-1/2 overflow-visible" viewBox="0 0 100 8" preserveAspectRatio="none">
          <path d={`M0,${5 + r()} C30,${2 + r() * 2} 70,${6 - r() * 2} 100,${3 + r() * 2}`} pathLength={1} className="pen-draw" style={{ ...stroke, strokeWidth: 1.6 }} />
        </svg>
      )}
    </span>
  )
}

/** A short hand-drawn arrow, for margin notes. */
export function Arrow({ seed, className = '' }: { seed: string; className?: string }) {
  const r = rng(seed)
  return (
    <svg aria-hidden className={`h-4 w-7 overflow-visible ${className}`} viewBox="0 0 28 16">
      <path d={`M1,${9 + r() * 3} C9,${4 + r() * 3} 17,${11 - r() * 3} 25,8 M20,${3 + r()} L25,8 L${19 + r()},12`} pathLength={1} className="pen-draw" style={{ ...stroke, strokeWidth: 1.4 }} />
    </svg>
  )
}

/** The designer's handwriting in the margin. */
export function Note({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`font-[family-name:var(--font-hand)] text-[15px] leading-5 text-sepia ${className}`}>{children}</span>
}

/** Two strips of masking tape holding a photo to the sheet. */
export function Tape({ seed }: { seed: string }) {
  const r = rng(seed)
  const strip = (left: boolean) => (
    <span aria-hidden className="pointer-events-none absolute -top-2.5 h-5 w-16 bg-[#e9e1cc]/80 shadow-[0_1px_1px_rgba(0,0,0,0.06)]"
      style={{ [left ? 'left' : 'right']: `${8 + r() * 14}%`, transform: `rotate(${(left ? -1 : 1) * (4 + r() * 6)}deg)` }} />
  )
  return <>{strip(true)}{strip(false)}</>
}

/** A tiny, stable rotation for things laid on the table. */
export const tilt = (seed: string, max = 1.6) => `rotate(${((rng(seed)() - 0.5) * 2 * max).toFixed(2)}deg)`
