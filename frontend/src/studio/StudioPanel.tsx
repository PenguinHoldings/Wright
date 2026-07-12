/**
 * Session panel (W2.6) — the visible, honest identity of the project at the top of the
 * workspace's left column. No taste object: what you see is what conditions the agent —
 * the active Look, a few library references (facts, retrievable), and the confirmed-
 * decisions log (only things the user actually chose, latest per key).
 */
import { useEffect } from 'react'
import { useBoard } from './board-store'
import { useLooks } from '../refs/looks'
import { useDecisions } from '../refs/decisions'
import { useView } from '../app-view'

export default function StudioPanel() {
  const looks = useLooks((s) => s.looks)
  const activeLookId = useLooks((s) => s.activeId)
  const choose = useLooks((s) => s.choose)
  const load = useLooks((s) => s.load)
  const cards = useBoard((s) => s.cards)
  const decisions = useDecisions((s) => s.decisions)
  const removeDecision = useDecisions((s) => s.remove)
  const setView = useView((s) => s.setView)

  useEffect(() => { void load() }, [load])

  const thumbs = cards.slice(0, 4)

  return (
    <div className="border-b border-wright-border px-5 py-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-widest text-wright-gray">Session</span>
        <button
          onClick={() => setView('studio')}
          className="text-[11px] text-wright-mute transition-colors hover:text-wright-accent"
        >
          Library →
        </button>
      </div>

      {/* Looks — curated starting points; choosing one seeds the decision log visibly. */}
      {looks.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {looks.map((l) => (
            <button
              key={l.id}
              onClick={() => choose(l.id)}
              title={l.description}
              className={`rounded-full px-3 py-1 text-xs transition-colors ${
                l.id === activeLookId
                  ? 'bg-wright-accent text-wright-black'
                  : 'border border-wright-border text-wright-gray hover:border-wright-accent hover:text-wright-white'
              }`}
            >
              {l.name}
            </button>
          ))}
        </div>
      )}

      {/* Library glance — the references the agent can retrieve from. */}
      {thumbs.length > 0 && (
        <button onClick={() => setView('studio')} className="mb-3 flex items-center gap-1.5" title="Open the Library">
          {thumbs.map((c) => (
            <span key={c.id} className="h-9 w-9 overflow-hidden rounded-md ring-1 ring-wright-border">
              <img src={c.src} alt="" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} />
            </span>
          ))}
          {cards.length > thumbs.length && (
            <span className="ml-1 text-[11px] text-wright-mute">+{cards.length - thumbs.length}</span>
          )}
        </button>
      )}

      {/* Confirmed decisions — the honest profile. Empty state stays quiet. */}
      {decisions.length > 0 && (
        <div className="flex flex-col gap-1">
          {[...decisions].reverse().map((d) => (
            <div key={d.key} className="group flex items-baseline justify-between gap-2 text-[11px]">
              <span className="shrink-0 uppercase tracking-wider text-wright-mute">{d.key.replace(/_/g, ' ')}</span>
              <span className="min-w-0 flex-1 truncate text-right text-wright-white/80 capitalize">
                {d.value}{d.refId ? <span className="ml-1 text-wright-mute">({d.refId})</span> : null}
              </span>
              <button
                onClick={() => removeDecision(d.key)}
                aria-label={`Forget ${d.key}`}
                className="text-wright-mute opacity-0 transition-opacity hover:text-wright-white group-hover:opacity-100"
              >✕</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
