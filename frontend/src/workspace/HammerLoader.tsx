/**
 * HammerLoader — Wright's "thinking" indicator. Wright is an Old-English word for a maker or
 * craftsman (wheelwright, playwright, cartwright), so the loader is a small claw hammer tapping,
 * paired with rotating craft/design phrases (a nod to Claude's "Cooking…"). "Wrighting…" leads.
 *
 * `HammerMark` is the same hammer, static and subtle — Wright's byline mark in the transcript.
 */
import { useEffect, useState } from 'react'

const PHRASES = [
  'Cooking…', 'Joinery…', 'Dovetailing…', 'Drafting…', 'Planing…', 'Mitring…',
  'Measuring twice…', 'Massing…', 'Composing…', 'Mood-boarding…', 'Chiselling…',
  'Sanding the edges…', 'Framing…', 'Squaring up…', 'Sketching…',
]

/** A clean claw-hammer glyph in 🔨 orientation (head upper-left, handle to lower-right).
 *  `animated` drives the tap + spark; off for the static byline mark. */
function Hammer({ size = 22, animated = false }: { size?: number; animated?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className="shrink-0 text-wright-accent" aria-hidden>
      <g className={animated ? 'wright-hammer' : ''}>
        {/* handle — diagonal down to the lower-right (the grip) */}
        <rect x="13.6" y="9" width="2.6" height="13.5" rx="1.3" fill="currentColor"
              transform="rotate(34 14.9 9)" />
        {/* head — the heavy bar; its left end is the striking face */}
        <rect x="5" y="5" width="13" height="5.2" rx="2.2" fill="currentColor" />
        {/* a hint of the claw split on the right cheek */}
        <rect x="15.6" y="5" width="2.4" height="5.2" rx="1.1" fill="currentColor" opacity="0.5" />
      </g>
      {/* spark on the striking face at the bottom of the tap */}
      <circle className={animated ? 'wright-spark' : ''} cx="7" cy="13.5" r="1.6" fill="currentColor" opacity="0" />
    </svg>
  )
}

/** Static, subtle byline mark for Wright's replies. */
export function HammerMark({ className = '' }: { className?: string }) {
  return <span className={`inline-flex ${className}`}><Hammer size={18} /></span>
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
    }, 1900)
    return () => clearInterval(id)
  }, [])

  return (
    <div className="flex items-center gap-2 py-1">
      <Hammer animated />
      <span key={phrase} className="wright-phrase-in font-ui text-[13px] text-wright-mute">{phrase}</span>
    </div>
  )
}
