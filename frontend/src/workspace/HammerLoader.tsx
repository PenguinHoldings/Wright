/**
 * HammerLoader — Wright's "thinking" indicator. Wright is an Old-English word for a maker or
 * craftsman (wheelwright, playwright, cartwright), so the loader is a little hammer striking a
 * line, paired with rotating craft/design phrases (a nod to Claude's "Cooking…"). The signature
 * "Wrighting…" always leads.
 *
 * `HammerMark` is the same hammer, static — used as the agent's byline monogram in the
 * transcript so Wright's replies read like a signed column rather than anonymous text.
 */
import { useEffect, useState } from 'react'

const PHRASES = [
  'Cooking…', 'Joinery…', 'Dovetailing…', 'Drafting…', 'Planing…', 'Mitring…',
  'Measuring twice…', 'Massing…', 'Composing…', 'Mood-boarding…', 'Chiselling…',
  'Sanding the edges…', 'Framing…', 'Squaring up…', 'Sketching…',
]

/** The hammer glyph. `animated` drives the strike + spark; off for the static byline mark. */
function Hammer({ size = 26, animated = false }: { size?: number; animated?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0 text-wright-accent" aria-hidden>
      {/* baseline the hammer strikes */}
      <line x1="5" y1="27.5" x2="15" y2="27.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.35" />
      <circle className={animated ? 'wright-spark' : ''} cx="9" cy="24.5" r="1.7" fill="currentColor" opacity={animated ? 0 : 0} />
      <g className={animated ? 'wright-hammer' : ''}>
        {/* handle */}
        <rect x="14.6" y="9" width="3" height="14.5" rx="1.5" fill="currentColor" />
        {/* head */}
        <rect x="8.5" y="5.5" width="13" height="5.4" rx="1.6" fill="currentColor" />
        {/* claw notch hint */}
        <rect x="8.5" y="5.5" width="2.4" height="5.4" rx="1.2" fill="currentColor" opacity="0.55" />
      </g>
    </svg>
  )
}

/** Static byline monogram for Wright's replies. */
export function HammerMark({ className = '' }: { className?: string }) {
  return (
    <span className={`grid h-7 w-7 place-items-center rounded-full ring-1 ring-wright-border bg-wright-surface ${className}`}>
      <Hammer size={18} />
    </span>
  )
}

export default function HammerLoader() {
  const [phrase, setPhrase] = useState('Wrighting…')  // the signature leads
  useEffect(() => {
    const id = setInterval(() => {
      setPhrase((prev) => {
        let next = prev
        while (next === prev) next = PHRASES[Math.floor(Math.random() * PHRASES.length)]
        return next
      })
    }, 1800)
    return () => clearInterval(id)
  }, [])

  return (
    <div className="flex items-center gap-2.5 px-0.5 py-1.5">
      <Hammer animated />
      <span key={phrase} className="wright-phrase-in font-display text-sm italic text-wright-accent/90">{phrase}</span>
    </div>
  )
}
