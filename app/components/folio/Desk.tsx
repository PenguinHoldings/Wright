'use client'

/**
 * The designer's desk under each sheet: a coloured surface (each stage its own colour, from the
 * materials of a Cairo home — plaster, Nile blue, sage, ochre, clay) and the objects a studio
 * actually has lying around: paint chips in the client's own colours, a fabric swatch, a tile
 * sample, a rubber stamp. Character with meaning: the chips change as Wright learns.
 * Objects sit in the gutters on wide screens and never cover the sheet's content.
 */
import type { Profile } from '@wright/engine'
import type { CSSProperties, ReactNode } from 'react'
import { tilt } from './Pen'

/** Desk colours per sheet. */
export const DESK = {
  plaster: '#e7d5cb',
  nile: '#b9cadb',
  sage: '#c3cdb6',
  ochre: '#e3cf9f',
  clay: '#dcb3a0',
} as const
export type DeskTone = keyof typeof DESK

export function Desk({ tone, children, objects }: { tone: DeskTone; children: ReactNode; objects?: ReactNode }) {
  return (
    <div className="desk min-h-[calc(100dvh-56px)] overflow-x-clip transition-colors duration-700" style={{ '--desk': DESK[tone] } as CSSProperties}>
      <div className="relative mx-auto max-w-[68rem] px-2 pb-16 pt-2 md:px-6 md:pt-8 xl:px-0">
        {/* Under the sheet: objects peek out from its edges and never cover what's on it. */}
        {objects && <div aria-hidden className="pointer-events-none absolute inset-0 z-0 hidden xl:block">{objects}</div>}
        <div className="folio-paper relative z-10 mx-auto min-h-[82dvh] shadow-[0_1px_2px_rgba(37,39,42,0.08),0_14px_36px_-14px_rgba(37,39,42,0.35)] md:[transform:rotate(-0.25deg)]">
          {children}
        </div>
      </div>
    </div>
  )
}

// ─── Colours of the profile, as paint chips ────────────────────────────────

const HEX: Record<string, string> = {
  'neutral:white': '#f3f0ea', 'neutral:cream': '#eee3cc', 'neutral:beige': '#dac7a9', 'neutral:greige': '#c8bfb1', 'neutral:grey': '#b6b9bb',
  'accent:green': '#8b9a79', 'accent:blue': '#5b7794', 'accent:terracotta': '#b8674a', 'accent:mustard': '#c99a3e', 'accent:brown': '#7a5a43',
  'accent:black': '#2b2b2b', 'accent:red': '#9e3b32', 'accent:purple': '#6e5a7e',
  'wood_tone:pale': '#d8bf94', 'wood_tone:mid': '#a87c4f', 'wood_tone:dark': '#5e4030',
  'metal:brass': '#b08d57', 'metal:bronze': '#7d5f3f', 'metal:black': '#303030', 'metal:chrome': '#c5c8ca',
}
const NAME: Record<string, string> = {
  'neutral:white': 'chalk white', 'neutral:cream': 'cream', 'neutral:beige': 'sand', 'neutral:greige': 'greige', 'neutral:grey': 'soft grey',
  'accent:green': 'sage', 'accent:blue': 'Nile blue', 'accent:terracotta': 'terracotta', 'accent:mustard': 'ochre', 'accent:brown': 'chocolate',
  'accent:black': 'ink', 'accent:red': 'oxblood', 'accent:purple': 'aubergine',
  'wood_tone:pale': 'pale oak', 'wood_tone:mid': 'teak', 'wood_tone:dark': 'walnut',
  'metal:brass': 'brass', 'metal:bronze': 'bronze', 'metal:black': 'iron', 'metal:chrome': 'nickel',
}
const DEFAULT = ['neutral:cream', 'wood_tone:pale', 'accent:green', 'metal:brass']

/** The client's colours so far: their best neutral, wood, accent and metal. */
export function chipsFor(p: Profile | null): { hex: string; name: string }[] {
  const pick = (dim: string, skip: string[] = []) => {
    const w = (p?.sets as Record<string, Record<string, number>> | undefined)?.[dim]
    const top = w && Object.entries(w).filter(([k, v]) => !skip.includes(k) && v > 0.15).sort((a, b) => b[1] - a[1])[0]
    return top ? `${dim}:${top[0]}` : undefined
  }
  const keys = [pick('neutral'), pick('wood_tone', ['none']), pick('accent', ['none']), pick('metal')]
  return keys.map((k, i) => k ?? DEFAULT[i]!).map((k) => ({ hex: HEX[k] ?? '#ccc', name: NAME[k] ?? k }))
}

// ─── The objects ───────────────────────────────────────────────────────────

const place = (style: CSSProperties, seed: string, max = 8): CSSProperties => ({ position: 'absolute', ...style, transform: tilt(seed, max) })

/** A fan of paint chips: the client's own colours, labelled by hand. */
export function PaintChips({ chips, style }: { chips: { hex: string; name: string }[]; style: CSSProperties }) {
  return (
    <div style={place(style, 'chips', 10)} className="w-[132px]">
      {chips.map((c, i) => (
        <div key={i} className="absolute left-0 top-0 w-[112px] bg-[#fbfaf6] p-1.5 pb-6 shadow-[0_2px_6px_rgba(37,39,42,0.18)] transition-colors duration-700"
          style={{ transform: `rotate(${(i - 1.5) * 9}deg) translateX(${i * 4}px)`, transformOrigin: '12px 150px' }}>
          <span className="block h-[92px] transition-colors duration-700" style={{ background: c.hex }} />
          <span className="absolute bottom-1.5 left-2 font-[family-name:var(--font-hand)] text-[13px] text-graphite">{c.name}</span>
        </div>
      ))}
    </div>
  )
}

/** A fabric swatch with a pinked edge and a woven texture. */
export function Swatch({ color = '#c9b79a', style, label = 'linen, natural' }: { color?: string; style: CSSProperties; label?: string }) {
  return (
    <div style={place(style, label, 9)} className="w-[118px]">
      <div className="h-[118px] shadow-[0_3px_8px_rgba(37,39,42,0.2)]" style={{
        background: `repeating-linear-gradient(0deg, rgba(255,255,255,0.13) 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, rgba(0,0,0,0.07) 0 1px, transparent 1px 3px), ${color}`,
        clipPath: 'polygon(0 4%,4% 0,8% 4%,12% 0,16% 4%,20% 0,24% 4%,28% 0,32% 4%,36% 0,40% 4%,44% 0,48% 4%,52% 0,56% 4%,60% 0,64% 4%,68% 0,72% 4%,76% 0,80% 4%,84% 0,88% 4%,92% 0,96% 4%,100% 0,100% 100%,0 100%)',
      }} />
      <p className="mt-1 bg-[#fbfaf6] px-2 py-0.5 font-[family-name:var(--font-mono)] text-[9px] uppercase tracking-[0.12em] text-pencil shadow-[0_1px_2px_rgba(37,39,42,0.12)]">{label}</p>
    </div>
  )
}

/** A terrazzo tile sample. */
export function Tile({ style }: { style: CSSProperties }) {
  const chips = Array.from({ length: 26 }, (_, i) => ({ x: (i * 37) % 100, y: (i * 61) % 100, r: 2 + ((i * 13) % 5), c: ['#b8674a', '#8b9a79', '#5e4030', '#dac7a9', '#2b2b2b'][i % 5] }))
  return (
    <div style={place(style, 'tile', 7)} className="h-[104px] w-[104px] overflow-hidden rounded-[3px] shadow-[0_3px_8px_rgba(37,39,42,0.22)]">
      <svg viewBox="0 0 100 100" className="h-full w-full"><rect width="100" height="100" fill="#ece6dc" />{chips.map((c, i) => <ellipse key={i} cx={c.x} cy={c.y} rx={c.r} ry={c.r * 0.7} fill={c.c} transform={`rotate(${i * 29} ${c.x} ${c.y})`} />)}</svg>
    </div>
  )
}

/** A rubber stamp, slightly uneven ink. */
export function Stamp({ top, bottom, style, color = '#b8674a' }: { top: string; bottom: string; style: CSSProperties; color?: string }) {
  return (
    <div style={place(style, top, 14)} className="h-[112px] w-[112px] opacity-80 mix-blend-multiply">
      <svg viewBox="0 0 120 120" className="h-full w-full" style={{ color }}>
        <defs><path id={`stamp-${top}`} d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" /></defs>
        <circle cx="60" cy="60" r="56" fill="none" stroke="currentColor" strokeWidth="3" />
        <circle cx="60" cy="60" r="34" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <text fontFamily="IBM Plex Mono, monospace" fontSize="10.5" letterSpacing="3" fill="currentColor"><textPath href={`#stamp-${top}`}>{`${top} · ${bottom} · `}</textPath></text>
        <text x="60" y="66" textAnchor="middle" fontFamily="Libre Caslon Display, serif" fontSize="19" fill="currentColor">W</text>
      </svg>
    </div>
  )
}

/** A coffee ring on the desk — someone has been working here. */
export function CoffeeRing({ style }: { style: CSSProperties }) {
  return <div style={{ position: 'absolute', ...style }} className="h-[120px] w-[120px] rounded-full border-[5px] border-[#8a5a2b]/10 [box-shadow:inset_0_0_0_2px_rgba(138,90,43,0.05)]" />
}
