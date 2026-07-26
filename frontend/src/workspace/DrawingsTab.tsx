/**
 * Drawings tab — the compile output.
 *
 * Every other stage tab shows a view of the design; this one shows the artifact the
 * construction industry actually runs on. The set regenerates from the live scene on every
 * edit, so the sheets can never drift from the model, the Bill, or the scope of work.
 *
 * Sheets appear only when the scene has something to say on them: no annotations, no MEP
 * sheets. That is deliberate — six near-empty drawings of a bare shell would undercut the
 * whole point.
 */
import { useMemo, useState } from 'react'
import { useScene } from '../scene/store'
import { getAsset } from '../scene/asset-catalog'
import { renderSet, type ProductLookup } from '../drawings/sheets'

/** The furniture schedule prints whatever the catalog knows about each placed item, so the
 *  sheet a contractor prices against carries the same retailer and price as the Bill. */
const lookup: ProductLookup = (assetKey) => {
  const asset = getAsset(assetKey)
  if (!asset) return undefined
  return { name: asset.name, retailer: asset.retailer, price_egp: asset.price_egp }
}

export default function DrawingsTab() {
  const scene = useScene((s) => s.scene)
  const sheets = useMemo(() => renderSet(scene, lookup), [scene])
  const [selected, setSelected] = useState(0)

  // Clamp during render rather than in an effect: a sheet disappears the moment its
  // annotations are undone, and correcting that in an effect would cascade a second render.
  const active = selected < sheets.length ? selected : 0
  const current = sheets[active]

  const download = (svg: string, name: string) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="h-full overflow-y-auto bg-ground">
      <div className="mx-auto max-w-[1180px] px-8 py-10">
        <header className="border-b border-hairline pb-6">
          <div className="flex items-start justify-between gap-6">
            <div>
              <h1 className="text-[22px] font-medium tracking-tight text-ink">Drawings</h1>
              <p className="mt-1 max-w-[640px] text-[13px] text-mute">
                Generated from the project model. Quantities and specification match the bill exactly.
                Schematic issue — structural and MEP design to be certified by a licensed engineer.
              </p>
            </div>
            {current && (
              <button
                onClick={() => download(current.svg, `${current.meta.number}-${current.meta.kind}.svg`)}
                className="shrink-0 rounded-md border border-hairline px-3 py-1.5 text-[12.5px] text-ink-soft transition-colors hover:border-line hover:text-ink"
              >
                Download sheet
              </button>
            )}
          </div>
        </header>

        {sheets.length === 0 ? (
          <div className="mt-10 rounded-xl border border-dashed border-line bg-panel/50 px-6 py-16 text-center">
            <p className="text-[14px] text-ink-soft">No drawings yet.</p>
            <p className="mt-1 text-[12.5px] text-mute">Import a plan or describe a space, and the set generates itself.</p>
          </div>
        ) : (
          <>
            {/* Sheet index — the drawing register, numbers first the way a set is filed. */}
            <nav className="mt-6 flex flex-wrap gap-2">
              {sheets.map((s, i) => (
                <button
                  key={s.meta.number}
                  onClick={() => setSelected(i)}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                    i === active
                      ? 'border-brass bg-gold-wash'
                      : 'border-hairline bg-panel hover:border-line hover:bg-inset/50'
                  }`}
                >
                  <div className="font-data text-[11.5px] font-medium text-ink">{s.meta.number}</div>
                  <div className="mt-0.5 text-[12px] text-mute">{s.meta.title}</div>
                </button>
              ))}
            </nav>

            <div className="mt-6 overflow-x-auto rounded-xl border border-hairline bg-panel p-4 shadow-sm">
              {/* The sheet is a fixed-aspect A3; let it scroll rather than squash. */}
              <div
                className="mx-auto min-w-[860px] [&>svg]:h-auto [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: current.svg }}
              />
            </div>

            <p className="mt-3 font-data text-[11px] text-mute">
              {sheets.length} sheet{sheets.length === 1 ? '' : 's'} · A3 · 1:50
            </p>
          </>
        )}
      </div>
    </div>
  )
}
