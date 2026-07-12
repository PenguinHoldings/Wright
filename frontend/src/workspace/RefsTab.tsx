/**
 * References tab — the project's references as a grid library (the Claude-artifacts
 * pattern; replaces the spatial Studio board). Everything the agent can see lives here,
 * honestly: the reference cards with their factual indexes, the active Look, and the
 * confirmed-decisions log. Import by drop, paste, URL, or file picker.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLibrary, type ReferenceCard } from '../refs/library'
import { seedLibrary } from '../refs/seed'
import { importImageBlob, importFromUrl, looksLikeUrl } from '../refs/import'
import { isIndexing } from '../refs/indexer'
import { useLooks } from '../refs/looks'
import { useDecisions } from '../refs/decisions'
import { useStage } from './stage'

export default function RefsTab() {
  const cards = useLibrary((s) => s.cards)
  const remove = useLibrary((s) => s.remove)
  const togglePin = useLibrary((s) => s.togglePin)
  const [dragOver, setDragOver] = useState(false)
  const [url, setUrl] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const active = useStage((s) => s.tab) === 'references'

  // First-visit demo seed. Skipped if the user has already added anything.
  useEffect(() => {
    if (cards.length === 0) seedLibrary()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Clipboard import — the screenshot workflow. Only while this tab is showing, and
  // never while typing in an input (the composer keeps its own paste handling).
  useEffect(() => {
    if (!active) return
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      const images = Array.from(e.clipboardData?.items ?? []).filter((it) => it.type.startsWith('image/'))
      if (images.length > 0) {
        e.preventDefault()
        images.forEach((it) => { const b = it.getAsFile(); if (b) void importImageBlob(b, 'paste') })
        return
      }
      const text = e.clipboardData?.getData('text') ?? ''
      if (looksLikeUrl(text)) { e.preventDefault(); void importFromUrl(text) }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [active])

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    Array.from(e.dataTransfer.files)
      .filter((f) => f.type.startsWith('image/'))
      .forEach((f) => { void importImageBlob(f, 'upload') })
  }, [])

  const submitUrl = useCallback(() => {
    const u = url.trim()
    if (!looksLikeUrl(u)) return
    setUrl('')
    void importFromUrl(u)
  }, [url])

  return (
    <div
      className="h-full overflow-y-auto bg-ground"
      onDrop={onDrop}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDragOver(true) }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragOver(false) }}
    >
      <div className="mx-auto max-w-[1060px] px-8 py-10">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
          <div>
            <h1 className="text-[22px] font-medium tracking-tight text-ink">References</h1>
            <p className="mt-1 text-[13px] text-mute">
              What Wright designs from. Drop or paste images, or paste a page link — each one is read once and becomes retrievable.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submitUrl() }}
              placeholder="Paste an image or page URL…"
              className="w-[260px] rounded-lg border border-hairline bg-panel px-3 py-1.5 text-[12.5px] text-ink placeholder-mute outline-none transition-colors focus:border-line"
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                Array.from(e.target.files ?? []).forEach((f) => { void importImageBlob(f, 'upload') })
                e.target.value = ''
              }}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-hairline bg-panel px-3.5 py-1.5 text-[12.5px] text-ink transition-colors hover:border-line"
            >
              Add images
            </button>
          </div>
        </header>

        <LooksRow />

        {cards.length === 0 ? (
          <div className="mt-10 rounded-xl border border-dashed border-line bg-panel/50 px-6 py-16 text-center">
            <p className="text-[14px] text-ink-soft">No references yet.</p>
            <p className="mt-1 text-[12.5px] text-mute">Drop images anywhere on this page, or paste a screenshot.</p>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {cards.map((c) => (
              <RefTile key={c.id} card={c} onRemove={() => remove(c.id)} onPin={() => togglePin(c.id)} />
            ))}
          </div>
        )}

        <DecisionsPanel />
      </div>

      {dragOver && (
        <div className="pointer-events-none fixed inset-3 z-40 grid place-items-center rounded-xl border-2 border-dashed border-brass/60 bg-gold-wash/60">
          <span className="rounded-lg bg-panel px-4 py-2 text-[13px] text-ink shadow-sm">Release to add to references</span>
        </div>
      )}
    </div>
  )
}

function RefTile({ card, onRemove, onPin }: { card: ReferenceCard; onRemove: () => void; onPin: () => void }) {
  const reading = isIndexing(card.id)
  return (
    <figure className="group overflow-hidden rounded-xl border border-hairline bg-panel transition-shadow hover:shadow-sm">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-inset">
        <img
          src={card.src}
          alt={card.note || 'reference'}
          loading="lazy"
          className="h-full w-full object-cover"
          onError={(e) => { e.currentTarget.style.visibility = 'hidden' }}
        />
        <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          <button
            onClick={onPin}
            title={card.pinned ? 'Unpin — stop sending with every directive' : 'Pin — send with every directive'}
            className={`rounded-md px-2 py-1 text-[11px] shadow-sm backdrop-blur transition-colors ${
              card.pinned ? 'bg-brass text-white' : 'bg-panel/90 text-ink-soft hover:text-ink'
            }`}
          >
            {card.pinned ? 'Pinned' : 'Pin'}
          </button>
          <button
            onClick={onRemove}
            aria-label="Remove reference"
            className="rounded-md bg-panel/90 px-2 py-1 text-[11px] text-ink-soft shadow-sm backdrop-blur transition-colors hover:text-ink"
          >
            ✕
          </button>
        </div>
        {card.pinned && (
          <span className="absolute left-2 top-2 rounded-md bg-brass px-1.5 py-0.5 text-[10px] text-white group-hover:hidden">Pinned</span>
        )}
      </div>
      <figcaption className="px-3 py-2.5">
        <p className="line-clamp-2 text-[12px] leading-snug text-ink-soft">
          {reading ? 'Reading…' : card.note || '—'}
        </p>
        {card.index?.materials && card.index.materials.length > 0 && (
          <p className="mt-1 truncate text-[11px] text-mute">{card.index.materials.join(' · ')}</p>
        )}
      </figcaption>
    </figure>
  )
}

/** Curated starting points. Choosing one seeds the decisions log — visibly, below. */
function LooksRow() {
  const looks = useLooks((s) => s.looks)
  const activeLookId = useLooks((s) => s.activeId)
  const choose = useLooks((s) => s.choose)
  const load = useLooks((s) => s.load)
  useEffect(() => { void load() }, [load])

  if (looks.length === 0) return null
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-[13px] font-medium text-ink">Looks</h2>
      <div className="flex flex-wrap gap-2">
        {looks.map((l) => (
          <button
            key={l.id}
            onClick={() => choose(l.id)}
            title={l.description}
            className={`rounded-lg border px-3.5 py-1.5 text-[12.5px] transition-colors ${
              l.id === activeLookId
                ? 'border-brass bg-gold-wash text-ink'
                : 'border-hairline bg-panel text-ink-soft hover:border-line hover:text-ink'
            }`}
          >
            {l.name}
          </button>
        ))}
      </div>
    </section>
  )
}

/** The honest profile: only things the user actually chose, latest per key. */
function DecisionsPanel() {
  const decisions = useDecisions((s) => s.decisions)
  const removeDecision = useDecisions((s) => s.remove)
  if (decisions.length === 0) return null
  return (
    <section className="mt-10 border-t border-hairline pt-6">
      <h2 className="mb-1 text-[13px] font-medium text-ink">Confirmed decisions</h2>
      <p className="mb-3 text-[12px] text-mute">
        Choices made this project. Wright prefers these when a directive is unspecific — an explicit request always wins.
      </p>
      <div className="max-w-[520px] overflow-hidden rounded-xl border border-hairline bg-panel">
        {[...decisions].reverse().map((d) => (
          <div key={d.key} className="group flex items-center justify-between gap-3 border-b border-hairline px-4 py-2.5 last:border-b-0">
            <span className="shrink-0 text-[12px] capitalize text-mute">{d.key.replace(/_/g, ' ')}</span>
            <span className="min-w-0 flex-1 truncate text-right text-[12.5px] capitalize text-ink">
              {d.value}{d.refId ? <span className="ml-1 font-data text-[10.5px] text-mute">({d.refId})</span> : null}
            </span>
            <button
              onClick={() => removeDecision(d.key)}
              aria-label={`Forget ${d.key}`}
              className="text-mute opacity-0 transition-opacity hover:text-ink group-hover:opacity-100"
            >✕</button>
          </div>
        ))}
      </div>
    </section>
  )
}
