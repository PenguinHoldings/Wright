/**
 * SpecSheet — the client-ready export (W4.3). A white "paper" view of the bill: project
 * name, finishes table (measured quantities), furniture table (retailer + price), totals.
 * Export is browser print-to-PDF: the sheet portals to <body>, the Workspace shell is
 * `print:hidden`, so window.print() emits just the document. Zero backend work.
 */
import { createPortal } from 'react-dom'
import { useScene } from '../scene/store'
import { useShopDrawer } from './shop-drawer-store'
import { useBill } from './bill'
import { fmtMoney } from './finishes'

export default function SpecSheet({ renderUrl }: { renderUrl?: string | null }) {
  const specOpen = useShopDrawer((s) => s.specOpen)
  const closeSpec = useShopDrawer((s) => s.closeSpec)
  const grade = useShopDrawer((s) => s.grade)
  const projectName = useScene((s) => s.scene.name)
  const bill = useBill()

  if (!specOpen) return null

  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

  return createPortal(
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/75 print:static print:overflow-visible print:bg-white">
      {/* Screen-only toolbar */}
      <div className="sticky top-0 z-10 flex items-center justify-end gap-2 px-6 py-3 print:hidden">
        <button
          onClick={() => window.print()}
          className="rounded-xl bg-wright-accent px-4 py-2 text-sm font-medium text-wright-black shadow-lg transition-opacity hover:opacity-90"
        >
          Print / Save PDF
        </button>
        <button
          onClick={closeSpec}
          className="rounded-xl border border-wright-border bg-wright-surface/90 px-4 py-2 text-sm text-wright-white backdrop-blur transition-colors hover:border-wright-accent"
        >
          Close
        </button>
      </div>

      {/* The paper */}
      <div className="mx-auto mb-12 w-[794px] max-w-full bg-white px-14 py-12 text-neutral-900 shadow-2xl print:mb-0 print:w-auto print:px-0 print:py-0 print:shadow-none">
        <header className="flex items-baseline justify-between border-b border-neutral-300 pb-5">
          <div>
            <div className="text-[11px] uppercase tracking-[0.2em] text-neutral-400">Wright · Specification</div>
            <h1 className="mt-1 font-display text-[28px] tracking-tight" style={{ fontVariationSettings: '"opsz" 32, "wght" 480' }}>
              {projectName}
            </h1>
          </div>
          <div className="text-right text-[11px] leading-relaxed text-neutral-500">
            <div>{date}</div>
            <div className="capitalize">{grade} grade</div>
          </div>
        </header>

        {renderUrl && (
          <img src={renderUrl} alt="Latest render" className="mt-6 w-full rounded-md object-cover" />
        )}

        <Section title="Finishes — measured from the scene">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-neutral-300 text-left text-[10px] uppercase tracking-wider text-neutral-400">
                <th className="py-1.5 pr-3 font-medium">Material</th>
                <th className="py-1.5 pr-3 font-medium">Where</th>
                <th className="py-1.5 pr-3 text-right font-medium">Area</th>
                <th className="py-1.5 pr-3 text-right font-medium">Qty</th>
                <th className="py-1.5 pr-3 font-medium">Product</th>
                <th className="py-1.5 text-right font-medium">Price</th>
              </tr>
            </thead>
            <tbody>
              {bill.finishes.map((l) => (
                <tr key={`${l.surfaces}:${l.material}`} className="border-b border-neutral-200">
                  <td className="py-2 pr-3 capitalize">{l.material}</td>
                  <td className="py-2 pr-3 text-neutral-500">{l.where}</td>
                  <td className="py-2 pr-3 text-right">{l.areaM2} m²</td>
                  <td className="py-2 pr-3 text-right">{l.qty} {l.unit}</td>
                  <td className="py-2 pr-3 text-neutral-500">{l.tier ? `${l.tier.product} — ${l.tier.retailer}` : '—'}</td>
                  <td className="py-2 text-right">{l.cost != null ? `${l.estimate ? '~' : ''}${fmtMoney(l.cost, l.currency)}` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <Section title="Furniture">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-neutral-300 text-left text-[10px] uppercase tracking-wider text-neutral-400">
                <th className="py-1.5 pr-3 font-medium">Item</th>
                <th className="py-1.5 pr-3 font-medium">Product</th>
                <th className="py-1.5 pr-3 font-medium">Retailer</th>
                <th className="py-1.5 text-right font-medium">Price</th>
              </tr>
            </thead>
            <tbody>
              {bill.furniture.map((f) => (
                <tr key={f.item.id} className="border-b border-neutral-200">
                  <td className="py-2 pr-3">{f.name}</td>
                  <td className="py-2 pr-3 text-neutral-500">{f.best?.title ?? '—'}</td>
                  <td className="py-2 pr-3 text-neutral-500">{f.best?.retailer ?? '—'}</td>
                  <td className="py-2 text-right">{f.best?.price ?? (f.loading ? '…' : '—')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        <div className="mt-8 ml-auto w-[280px]">
          <Row label={`Finishes · ${grade}`} value={fmtMoney(bill.finishesTotal)} />
          <Row label="Furniture" value={fmtMoney(bill.furnitureTotal)} />
          <div className="mt-1.5 flex items-baseline justify-between border-t border-neutral-900 pt-2">
            <span className="text-[11px] uppercase tracking-widest text-neutral-500">Project total</span>
            <span className="font-display text-[18px]" style={{ fontVariationSettings: '"opsz" 20, "wght" 480' }}>
              {bill.approx ? '~' : ''}{fmtMoney(bill.total)}
            </span>
          </div>
        </div>

        <footer className="mt-10 border-t border-neutral-200 pt-4 text-[10px] leading-relaxed text-neutral-400">
          Quantities are measured from the scene model: paint by wall area net of openings
          ({'≈'}10 m²/L, two coats), flooring by room area +10% cutting waste. ~ marks estimated
          market prices pending confirmed quotes. Furniture prices are per retailer listing and
          subject to availability. Generated by Wright.
        </footer>
      </div>
    </div>,
    document.body,
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-[11px] uppercase tracking-[0.18em] text-neutral-400">{title}</h2>
      {children}
    </section>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between py-0.5 text-[12px] text-neutral-600">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  )
}
