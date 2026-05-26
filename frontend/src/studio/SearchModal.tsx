/**
 * Search — the single navigation primitive. Centered modal, no chrome, Linear/Raycast
 * restraint. The same surface handles three things: searching uploaded refs (later),
 * pulling from Pinterest/web, and browsing Wright's curated editorial collections. With
 * no query, we show "Selected by Wright" inline; with a query, we show results. Enter
 * lands them on the canvas. Esc closes.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useBoard } from './board-store'
import { extractFromFilename } from './extract'

type Source = 'pinterest' | 'curated' | 'web'

interface FakeResult { src: string; filename: string }

// Pre-canned matches for the demo. Real version queries Pinterest API + the curated lib.
const FAKE_BY_QUERY: Record<string, FakeResult[]> = {
  sofa: [
    { src: '/refs/search/sofa_velvet_emerald.jpg', filename: 'sofa_velvet_emerald.jpg' },
    { src: '/refs/search/sofa_curved_cream.jpg',   filename: 'sofa_curved_cream.jpg' },
    { src: '/refs/search/sofa_chesterfield.jpg',   filename: 'sofa_chesterfield.jpg' },
    { src: '/refs/search/sofa_leather_tan.jpg',    filename: 'sofa_leather_tan.jpg' },
  ],
  plaster: [
    { src: '/refs/search/plaster_warm_close.jpg',    filename: 'plaster_warm_close.jpg' },
    { src: '/refs/search/plaster_grey_polished.jpg', filename: 'plaster_grey_polished.jpg' },
    { src: '/refs/search/plaster_lime_cream.jpg',    filename: 'plaster_lime_cream.jpg' },
  ],
  light: [
    { src: '/refs/search/mood_afternoon_loft.jpg', filename: 'mood_afternoon_loft.jpg' },
    { src: '/refs/search/mood_golden_hour.jpg',    filename: 'mood_golden_hour.jpg' },
    { src: '/refs/search/mood_overcast_studio.jpg', filename: 'mood_overcast_studio.jpg' },
  ],
  oak: [
    { src: '/refs/search/oak_floor_swatch.jpg',    filename: 'oak_floor_swatch.jpg' },
    { src: '/refs/search/oak_wide_plank.jpg',      filename: 'oak_wide_plank.jpg' },
  ],
}

// Curated collections shown when the search bar is empty (no query yet).
interface Collection { title: string; curator: string; count: number }
const CURATED: Collection[] = [
  { title: 'Architecturally at peace', curator: 'Studio Bracq',  count: 38 },
  { title: 'Material studies, vol. 4', curator: 'Atelier Aures', count: 52 },
  { title: 'The Belgian sensibility',  curator: 'Vermeulen',     count: 27 },
  { title: 'Light, after Kahn',        curator: 'Lina T.',       count: 41 },
]

function resultsFor(q: string): FakeResult[] {
  const key = Object.keys(FAKE_BY_QUERY).find((k) => q.toLowerCase().includes(k))
  return key ? FAKE_BY_QUERY[key] : []
}

export default function SearchModal({ onClose }: { onClose: () => void }) {
  const add = useBoard((s) => s.add)
  const [q, setQ] = useState('')
  const [source, setSource] = useState<Source>('pinterest')
  const inputRef = useRef<HTMLInputElement>(null)
  const results = useMemo(() => resultsFor(q), [q])

  useEffect(() => { inputRef.current?.focus() }, [])

  const onSubmit = () => {
    if (!results.length) return
    results.forEach((r, i) => {
      const { kind, note } = extractFromFilename(r.filename)
      add({
        id: `search_${Date.now()}_${i}`,
        src: r.src,
        x: 900 + (i % 3) * 38,
        y: 520 + Math.floor(i / 3) * 32,
        rotation: 0,
        width: 200,
        kind,
        note,
      })
    })
    onClose()
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-start justify-center bg-wright-black/60 pt-[16vh] backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[560px] max-w-[92vw] overflow-hidden border border-wright-border/80 bg-wright-surface shadow-[0_24px_80px_-20px_rgba(0,0,0,0.8)]"
      >
        {/* Input row — no icon, no border-radius, restraint */}
        <div className="border-b border-wright-border/60 px-6 py-5">
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onSubmit()}
            placeholder="Search references"
            className="w-full bg-transparent font-display text-[20px] text-wright-white placeholder-wright-mute outline-none"
            style={{ fontVariationSettings: '"opsz" 20, "wght" 380' }}
          />
        </div>

        {/* Source row — three text links, no buttons */}
        <div className="flex items-center justify-between border-b border-wright-border/60 px-6 py-2.5">
          <div className="flex items-center gap-5 text-[11px]">
            {(['pinterest', 'curated', 'web'] as Source[]).map((s) => (
              <button
                key={s}
                onClick={() => setSource(s)}
                className={`font-mono uppercase tracking-[0.18em] transition-colors ${
                  source === s ? 'text-wright-accent' : 'text-wright-gray hover:text-wright-mute'
                }`}
              >{s}</button>
            ))}
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-wright-gray">
            esc to close
          </span>
        </div>

        {/* Body: empty query → curated collections; with query → results */}
        <div className="max-h-[400px] overflow-auto px-6 py-5">
          {!q && (
            <>
              <p className="mb-4 font-mono text-[10px] uppercase tracking-[0.22em] text-wright-mute wright-editorial-rule">
                Selected by Wright
              </p>
              <div className="grid grid-cols-2 gap-px bg-wright-border/30">
                {CURATED.map((c) => (
                  <button
                    key={c.title}
                    className="group flex items-center justify-between bg-wright-surface px-4 py-3.5 text-left transition-colors hover:bg-wright-surface/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-[14px] text-wright-white" style={{ fontVariationSettings: '"opsz" 14, "wght" 420' }}>
                        {c.title}
                      </p>
                      <p className="mt-0.5 font-display text-[11px] italic text-wright-mute" style={{ fontVariationSettings: '"opsz" 12, "wght" 360' }}>
                        {c.curator}
                      </p>
                    </div>
                    <span className="font-mono text-[10px] text-wright-gray group-hover:text-wright-accent">
                      {c.count}
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-5 font-display text-[12px] italic text-wright-mute" style={{ fontVariationSettings: '"opsz" 12, "wght" 360' }}>
                Or type to search Pinterest, Wright's curated library, or the open web.
              </p>
            </>
          )}

          {q && results.length === 0 && (
            <p className="py-10 text-center font-display text-[13px] italic text-wright-mute" style={{ fontVariationSettings: '"opsz" 14, "wght" 360' }}>
              Nothing for "{q}". Try <span className="text-wright-white/80 not-italic">sofa</span>, <span className="text-wright-white/80 not-italic">plaster</span>, <span className="text-wright-white/80 not-italic">light</span>, or <span className="text-wright-white/80 not-italic">oak</span>.
            </p>
          )}

          {q && results.length > 0 && (
            <>
              <div className="grid grid-cols-3 gap-px bg-wright-border/30">
                {results.map((r) => (
                  <ResultTile key={r.src} src={r.src} />
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-wright-mute">
                  {results.length} match{results.length === 1 ? '' : 'es'}
                </span>
                <button
                  onClick={onSubmit}
                  className="group flex items-center gap-2 font-display text-[12.5px] text-wright-accent transition-opacity hover:opacity-80"
                  style={{ fontVariationSettings: '"opsz" 14, "wght" 420' }}
                >
                  <span>Add to canvas</span>
                  <kbd className="font-mono text-[10px] text-wright-mute group-hover:text-wright-accent">↵</kbd>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** Result tile — image with a quiet fallback if the file is missing (demo robustness). */
function ResultTile({ src }: { src: string }) {
  const [ok, setOk] = useState(true)
  return (
    <div className="relative aspect-square overflow-hidden bg-wright-surface">
      {ok ? (
        <img src={src} alt="" onError={() => setOk(false)} className="h-full w-full object-cover" />
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-stone-700/30 to-stone-950/60" />
      )}
    </div>
  )
}
