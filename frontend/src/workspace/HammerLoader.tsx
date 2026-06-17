/**
 * HammerLoader — Wright's "thinking" indicator. Wright is Old English for a maker/craftsman
 * (wheelwright, playwright, cartwright), so the loader is a chunky mallet that taps, paired with
 * rotating craft/design phrases (a nod to Claude's "Cooking…"). "Wrighting…" leads.
 *
 * `HammerMark` is the same mallet, static — Wright's small byline mark in the transcript.
 */
import { useEffect, useState } from 'react'

const PHRASES = [
  'Cooking…', 'Joinery…', 'Dovetailing…', 'Drafting…', 'Planing…', 'Mitring…',
  'Measuring twice…', 'Massing…', 'Composing…', 'Mood-boarding…', 'Chiselling…',
  'Sanding the edges…', 'Framing…', 'Squaring up…', 'Sketching…',
]

/** A chunky mallet glyph — a wide head over a thick handle (a clear T, not a thin diagonal that
 *  reads as a "7"). `animated` drives the tap + spark; off for the static byline mark. */
function Hammer({ size = 22, animated = false }: { size?: number; animated?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className="shrink-0 text-wright-accent" aria-hidden>
      <g className={animated ? 'wright-hammer' : ''}>
        {/* head — chunky striking block (its left end is the face) */}
        <rect x="3.4" y="4" width="16.2" height="6" rx="2.3" />
        {/* handle — thick and vertical */}
        <rect x="9.6" y="9.4" width="3.8" height="11" rx="1.9" />
      </g>
      {/* spark on the striking face, popping at the bottom of the tap */}
      <circle className={animated ? 'wright-spark' : ''} cx="4.6" cy="12.6" r="1.7" opacity="0" />
    </svg>
  )
}

/** Static byline mark for Wright's replies. */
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
    <div className="flex items-center gap-2 py-0.5">
      <Hammer animated />
      <span key={phrase} className="wright-phrase-in text-[13px] text-wright-mute">{phrase}</span>
    </div>
  )
}
