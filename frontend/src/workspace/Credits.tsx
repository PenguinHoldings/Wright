/**
 * Credits — visible attribution for the web-sourced proxy models (Poly Pizza CC-BY / CC0).
 * CC-BY *requires* credit wherever the work is distributed, and Wright is public — so this is a
 * compliance surface, not decoration. Reads the loaded catalog: any asset carrying an
 * `attribution` string is listed. Quiet, on-brand, dismissible.
 */
import { allAssets } from '../scene/asset-catalog'

export default function Credits({ onClose }: { onClose: () => void }) {
  // Dedupe by attribution line — several assets can share one author/licence.
  const lines = [...new Set(allAssets().map((a) => a.attribution).filter((s): s is string => !!s))].sort()

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-6" onClick={onClose}>
      <div
        className="flex max-h-[80vh] w-full max-w-[520px] flex-col rounded-2xl border border-hairline bg-panel shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <div>
            <div className="text-[11px] text-mute">Attributions</div>
            <div className="text-[14px] font-medium text-ink">3D model credits</div>
          </div>
          <button onClick={onClose} className="rounded-md px-2 py-0.5 text-[15px] text-mute hover:text-ink" aria-label="Close">✕</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <p className="mb-3 text-[12.5px] leading-relaxed text-mute">
            Some viewport proxy models are used under Creative Commons. The rendered look and the
            bill come from real regional products; these stand-in meshes are credited here per their
            licences.
          </p>
          {lines.length === 0 ? (
            <p className="text-[13px] text-mute">No third-party models are currently loaded.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {lines.map((l) => (
                <li key={l} className="text-[13px] leading-relaxed text-ink-soft">{l}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
