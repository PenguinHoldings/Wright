/**
 * Renders tab — the artifact shelf. Every photoreal render of this project, newest
 * first. The render is downstream of the scene: don't like one, edit the room and
 * render again.
 */
import { useRenders } from './renders'

export default function RendersTab() {
  const renders = useRenders((s) => s.renders)
  const remove = useRenders((s) => s.remove)

  return (
    <div className="h-full overflow-y-auto bg-ground">
      <div className="mx-auto max-w-[1060px] px-8 py-10">
        <header className="border-b border-hairline pb-6">
          <h1 className="text-[22px] font-medium tracking-tight text-ink">Renders</h1>
          <p className="mt-1 text-[13px] text-mute">
            Photoreal views of the current design. The scene is the source of truth — edit the room, then render again.
          </p>
        </header>

        {renders.length === 0 ? (
          <div className="mt-10 rounded-xl border border-dashed border-line bg-panel/50 px-6 py-16 text-center">
            <p className="text-[14px] text-ink-soft">No renders yet.</p>
            <p className="mt-1 text-[12.5px] text-mute">Use Render in the top bar, or ask Wright to render the view.</p>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2">
            {renders.map((r) => (
              <figure key={r.id} className="group overflow-hidden rounded-xl border border-hairline bg-panel">
                <a href={r.url} target="_blank" rel="noopener noreferrer" title="Open full size">
                  {/* referrerPolicy="no-referrer": the fal CDN rejects hot-linked <img> requests
                      that carry a localhost referer, so the inline image 403s while the link
                      (which sends no referrer) loads fine. Same fix CatalogTab uses. */}
                  <img src={r.url} alt="Render" referrerPolicy="no-referrer" className="aspect-[4/3] w-full object-cover" />
                </a>
                <figcaption className="flex items-center justify-between px-3.5 py-2.5">
                  <span className="font-data text-[11px] text-mute">
                    {new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <span className="flex gap-3 opacity-0 transition-opacity group-hover:opacity-100">
                    <a href={r.url} download target="_blank" rel="noopener noreferrer" className="text-[11.5px] text-brass hover:text-brass-deep">Download</a>
                    <button onClick={() => remove(r.id)} className="text-[11.5px] text-mute hover:text-ink">Remove</button>
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
