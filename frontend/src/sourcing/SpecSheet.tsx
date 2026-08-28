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
import { scopeOfWork, scopeItemCount, type Milestone } from './scope'

export default function SpecSheet({ renderUrl }: { renderUrl?: string | null }) {
  const specOpen = useShopDrawer((s) => s.specOpen)
  const closeSpec = useShopDrawer((s) => s.closeSpec)
  const grade = useShopDrawer((s) => s.grade)
  const scene = useScene((s) => s.scene)
  const bill = useBill()

  // Nothing below is computed until the sheet is actually opened — the scope-of-work walk was
  // running on every scene edit while the sheet was closed.
  if (!specOpen) return null

  const projectName = scene.name
  const milestones = scopeOfWork(scene)
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

  return createPortal(
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/75 print:static print:overflow-visible print:bg-white">
      {/* Screen-only toolbar */}
      <div className="sticky top-0 z-10 flex items-center justify-end gap-2 px-6 py-3 print:hidden">
        <button
          onClick={() => window.print()}
          className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white shadow-lg transition-opacity hover:opacity-85"
        >
          Print / Save PDF
        </button>
        <button
          onClick={closeSpec}
          className="rounded-lg border border-hairline bg-panel px-4 py-2 text-sm text-ink transition-colors hover:border-line"
        >
          Close
        </button>
      </div>

      {/* The paper */}
      <div className="mx-auto mb-12 w-[794px] max-w-full bg-white px-14 py-12 text-neutral-900 shadow-2xl print:mb-0 print:w-auto print:px-0 print:py-0 print:shadow-none">
        <header className="flex items-baseline justify-between border-b border-neutral-300 pb-5">
          <div>
            <div className="text-[11px] uppercase tracking-[0.2em] text-neutral-400">Wright · Specification</div>
            <h1 className="mt-1 text-[28px] font-medium tracking-tight">
              {projectName}
            </h1>
          </div>
          <div className="text-right text-[11px] leading-relaxed text-neutral-500">
            <div>{date}</div>
            <div className="capitalize">{grade} grade</div>
          </div>
        </header>

        {renderUrl && (
          <img src={renderUrl} alt="Latest render" referrerPolicy="no-referrer" className="mt-6 w-full rounded-md object-cover" />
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
                  <td className="py-2 pr-3 text-neutral-500">{f.productUrl ? f.name : '—'}</td>
                  <td className="py-2 pr-3 text-neutral-500">{f.retailer ?? '—'}</td>
                  <td className="py-2 text-right">{f.price != null ? fmtMoney(f.price) : 'no product'}</td>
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
            <span className="font-data text-[18px] font-medium">
              {bill.approx ? '~' : ''}{fmtMoney(bill.total)}
            </span>
          </div>
        </div>

        {milestones.length > 0 && (
          <Section title={`Scope of work — ${scopeItemCount(milestones)} items, ${milestones.length} milestones`}>
            <p className="mb-3 text-[11px] leading-relaxed text-neutral-500">
              The works a contractor quotes labour against, sequenced by trade. Each milestone
              is inspected and signed off by Wright before the next begins; the client pays on
              sign-off.
            </p>
            <div className="space-y-4">
              {milestones.map((m) => <MilestoneBlock key={m.id} milestone={m} />)}
            </div>
          </Section>
        )}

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

function MilestoneBlock({ milestone }: { milestone: Milestone }) {
  return (
    <div className="break-inside-avoid">
      <div className="flex items-baseline gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-900 text-[10px] font-medium text-white">{milestone.order}</span>
        <h3 className="text-[13px] font-medium text-neutral-800">{milestone.title}</h3>
      </div>
      <ul className="mt-2 space-y-2 border-l border-neutral-200 pl-4">
        {milestone.items.map((it, i) => (
          <li key={i} className="text-[11.5px]">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium text-neutral-800">
                {it.title}
                {it.structural && <span className="ml-1.5 rounded bg-[#D64545]/10 px-1 py-px text-[9px] font-medium uppercase tracking-wide text-[#B33]">verify structural</span>}
              </span>
              {it.detail && <span className="shrink-0 font-data text-[10.5px] text-neutral-500">{it.detail}</span>}
            </div>
            <div className="mt-0.5 text-[10.5px] leading-relaxed text-neutral-500">
              <span className="text-neutral-400">Sign-off:</span> {it.acceptance}
            </div>
          </li>
        ))}
      </ul>
    </div>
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
