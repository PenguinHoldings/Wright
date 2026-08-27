/**
 * Bill tab — the project's bill of materials as a first-class surface (the fit-out OS's
 * center of gravity). Two registers:
 *   FINISHES — measured quantities off the live scene IR (wall areas net of openings,
 *   floor polygons) priced against the graded catalog. Every line is a measurement.
 *   FURNITURE — every placed item with its best buyable match.
 * A grade switch re-prices finishes live; the spec sheet prints from here.
 */
import { useState } from 'react'
import { useScene } from '../scene/store'
import { useSelection } from '../scene/selection'
import { constructionLines, type ConstructionLine } from '../scene/construction'
import { useShopDrawer } from '../sourcing/shop-drawer-store'
import { useBill, type FurnitureLine } from '../sourcing/bill'
import { useStage } from './stage'
import { GRADES, finishesReady, fmtMoney, fmtCompact, type Grade, type PricedLine } from '../sourcing/finishes'
import ProductPicker from './ProductPicker'
import FinishProductPicker from './FinishProductPicker'

export default function BillTab() {
  const grade = useShopDrawer((s) => s.grade)
  const setGrade = useShopDrawer((s) => s.setGrade)
  const targetBudget = useShopDrawer((s) => s.targetBudget)
  const setBudget = useShopDrawer((s) => s.setBudget)
  const openSpec = useShopDrawer((s) => s.openSpec)
  const scene = useScene((s) => s.scene)
  const bill = useBill()

  const unpriced = bill.finishes.filter((l) => l.cost == null).length
  const unpricedFurniture = bill.furniture.filter((f) => f.unpriced).length
  const construction = constructionLines(scene)

  return (
    <div className="h-full overflow-y-auto bg-ground">
      <div className="mx-auto max-w-[860px] px-8 py-10">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
          <div>
            <h1 className="text-[22px] font-medium tracking-tight text-ink">Bill of materials</h1>
            <p className="mt-1 text-[13px] text-mute">
              Quantities measured from the scene — paint by wall area net of openings, flooring by room area +10% waste.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <BudgetField value={targetBudget} onChange={setBudget} />
            {/* Grade switch — the baseline finish grade. When a budget is set the allocator
                overrides it per-surface, so it dims to a fallback. */}
            <div className={`flex rounded-lg border border-hairline bg-panel p-0.5 transition-opacity ${targetBudget ? 'opacity-40' : ''}`}>
              {GRADES.map((g) => (
                <button
                  key={g}
                  onClick={() => setGrade(g as Grade)}
                  title={targetBudget ? 'Budget mode fits grades automatically — clear the budget to set one grade' : undefined}
                  className={`rounded-md px-3 py-1.5 text-[12px] capitalize transition-colors ${
                    grade === g ? 'bg-ink text-white' : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
            <button
              onClick={openSpec}
              className="rounded-lg border border-hairline bg-panel px-3.5 py-1.5 text-[12.5px] text-ink transition-colors hover:border-line"
            >
              Spec sheet
            </button>
          </div>
        </header>

        {bill.allocation && <AllocationBanner alloc={bill.allocation} />}

        <Section title="Finishes">
          {bill.finishes.length === 0 ? (
            <Empty>No surfaces yet — apply a wall or floor finish and it appears here, measured and priced.</Empty>
          ) : (
            <div className="overflow-hidden rounded-xl border border-hairline bg-panel">
              {bill.finishes.map((l) => <FinishRow key={`${l.surfaces}:${l.material}`} line={l} />)}
              {!finishesReady() && <p className="px-4 py-2 text-[11px] text-mute">Loading prices…</p>}
            </div>
          )}
        </Section>

        {construction.length > 0 && (
          <Section title="Construction & MEP">
            <div className="overflow-hidden rounded-xl border border-hairline bg-panel">
              {construction.map((c) => <ConstructionRow key={c.kind} line={c} />)}
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-mute">
              Quantified from the construction markup. Wall removals are flagged for structural
              verification — Wright specifies, a licensed engineer certifies.
            </p>
          </Section>
        )}

        <Section title="Furniture">
          {bill.furniture.length === 0 ? (
            <Empty>Nothing placed yet. Add pieces in the session — each one prices exactly once you pick the real product.</Empty>
          ) : (
            <div className="overflow-hidden rounded-xl border border-hairline bg-panel">
              {bill.furniture.map((f) => <FurnitureRow key={f.item.id} line={f} />)}
            </div>
          )}
        </Section>

        <footer className="mt-8 rounded-xl border border-hairline bg-panel px-5 py-4">
          <div className="flex items-baseline justify-between text-[13px] text-ink-soft">
            <span>Finishes · <span className="capitalize">{grade}</span></span>
            <span className="font-data">{fmtMoney(bill.finishesTotal)}</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between text-[13px] text-ink-soft">
            <span>Furniture</span>
            <span className="font-data">{fmtMoney(bill.furnitureTotal)}</span>
          </div>
          <div className="mt-3 flex items-baseline justify-between border-t border-hairline pt-3">
            <span className="text-[13px] font-medium text-ink">Project total</span>
            <span className="font-data text-[17px] font-medium text-ink">
              {bill.approx ? '~' : ''}{fmtMoney(bill.total)}
            </span>
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-mute">
            {unpriced > 0 && `${unpriced} finish${unpriced === 1 ? '' : 'es'} not yet priced. `}
            {unpricedFurniture > 0 && `${unpricedFurniture} piece${unpricedFurniture === 1 ? '' : 's'} need a product — pick one to price it exactly. `}
            Furniture and “exact” finishes are the real retail price of the bound product; ~ marks graded finish estimates — pick a tile to price a surface exactly.
          </p>
        </footer>
      </div>
    </div>
  )
}

function BudgetField({ value, onChange }: { value: number | null; onChange: (n: number | null) => void }) {
  return (
    <label className="flex items-center gap-2 rounded-lg border border-hairline bg-panel px-3 py-1.5" title="Set a target budget — Wright fits finish grades to it">
      <span className="text-[11px] uppercase tracking-wider text-mute">Budget</span>
      <span className="font-data text-[12px] text-mute">EGP</span>
      <input
        type="number"
        inputMode="numeric"
        placeholder="—"
        defaultValue={value ?? ''}
        onBlur={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
        className="w-24 bg-transparent font-data text-[13px] text-ink outline-none placeholder:text-mute"
      />
      {value != null && (
        <button onClick={() => onChange(null)} title="Clear budget" className="text-[12px] text-mute hover:text-ink">×</button>
      )}
    </label>
  )
}

function AllocationBanner({ alloc }: { alloc: import('../sourcing/allocator').Allocation }) {
  const ok = alloc.withinBudget
  return (
    <div className={`mt-5 rounded-xl border px-5 py-4 ${ok ? 'border-hairline bg-panel' : 'border-[#D64545]/40 bg-[#D64545]/5'}`}>
      <div className="flex items-baseline justify-between">
        <span className="text-[13px] font-medium text-ink">
          {ok ? 'Budget-fit grade mix' : 'Over budget'}
        </span>
        <span className="font-data text-[13px] text-ink">
          {fmtCompact(alloc.total)} <span className="text-mute">/ {fmtCompact(alloc.target)}</span>
        </span>
      </div>
      <ul className="mt-2 space-y-1">
        {alloc.notes.map((n, i) => (
          <li key={i} className="text-[12px] leading-relaxed text-ink-soft">{n}</li>
        ))}
      </ul>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-[13px] font-medium text-ink">{title}</h2>
      {children}
    </section>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-panel/50 px-5 py-8 text-center text-[12.5px] text-mute">
      {children}
    </div>
  )
}

function FinishRow({ line }: { line: PricedLine }) {
  const [picking, setPicking] = useState(false)
  // Coverings (m²) can bind a real tile for an exact price; paint (L) has no scraped product.
  const canBind = line.unit === 'm²'
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-hairline px-4 py-3 last:border-b-0">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13.5px] capitalize text-ink">{line.material}</span>
          {line.bound ? (
            <span className="shrink-0 rounded border border-brass/40 bg-gold/10 px-1.5 py-px text-[10px] text-brass">exact</span>
          ) : line.tier ? (
            <span className="shrink-0 rounded border border-hairline px-1.5 py-px text-[10px] capitalize text-mute">{line.grade}</span>
          ) : null}
        </div>
        <div className="mt-0.5 flex items-center gap-2 truncate text-[11.5px] text-mute">
          <span className="truncate">
            {line.where}
            {line.bound && line.product ? ` · ${line.product.title}` : line.tier ? ` · ${line.tier.product}` : ''}
          </span>
          {canBind && (
            <button
              onClick={() => setPicking(true)}
              className="shrink-0 rounded border border-hairline px-1.5 py-px text-[10.5px] text-ink-soft transition-colors hover:border-brass hover:text-brass"
            >
              {line.bound ? 'Change tile' : 'Pick a tile'}
            </button>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-baseline gap-6">
        <span className="font-data text-[12px] text-ink-soft">{line.areaM2} m²</span>
        <span className="font-data text-[12px] text-ink-soft">{line.qty} {line.unit}</span>
        <span className="w-[110px] text-right font-data text-[13px] text-ink">
          {line.cost != null ? `${line.estimate ? '~' : ''}${fmtMoney(line.cost, line.currency)}` : '—'}
        </span>
      </div>
      {picking && (
        <FinishProductPicker
          surfaces={line.surfaces}
          material={line.material}
          hasBinding={!!line.bound}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  )
}

function ConstructionRow({ line }: { line: ConstructionLine }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-hairline px-4 py-3 last:border-b-0">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-[13.5px] text-ink">{line.label}</span>
          {line.structural && (
            <span className="shrink-0 rounded bg-[#D64545]/10 px-1.5 py-px text-[10px] font-medium text-[#B33]">verify</span>
          )}
        </div>
        <div className="mt-0.5 truncate text-[11.5px] text-mute">{line.where}</div>
      </div>
      <span className="shrink-0 font-data text-[12px] text-ink-soft">{line.qty} {line.unit}</span>
    </div>
  )
}

function FurnitureRow({ line }: { line: FurnitureLine }) {
  const item = line.item
  const select = useSelection((s) => s.select)
  const setTab = useStage((s) => s.setTab)
  const [picking, setPicking] = useState(false)
  const image = item.product?.image

  return (
    <>
      <div className="group flex items-center gap-4 border-b border-hairline px-4 py-3 last:border-b-0">
        <button
          onClick={() => { select({ kind: 'item', id: item.id }); setTab('viewport') }}
          title="Show in the room"
          className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-inset ring-1 ring-hairline"
        >
          {image && (
            <img
              src={image}
              alt={line.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
              onError={(e) => { (e.currentTarget.style.visibility = 'hidden') }}
            />
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13.5px] text-ink">{line.name}</div>
          <div className="truncate text-[11.5px] text-mute">
            {line.retailer ?? (line.unpriced ? 'No product picked' : '')}
          </div>
        </div>
        <div className="shrink-0 text-right">
          {line.unpriced ? (
            <button
              onClick={() => setPicking(true)}
              className="rounded-md border border-line bg-panel px-2.5 py-1 text-[11.5px] text-brass transition-colors hover:border-brass"
            >
              Pick a product
            </button>
          ) : (
            <>
              <div className="font-data text-[13px] text-ink">{fmtMoney(line.price!)}</div>
              <div className="flex items-center justify-end gap-2">
                {line.productUrl && (
                  <a
                    href={line.productUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-brass opacity-0 transition-opacity hover:text-brass-deep group-hover:opacity-100"
                  >
                    View product
                  </a>
                )}
                <button
                  onClick={() => setPicking(true)}
                  className="text-[11px] text-mute opacity-0 transition-opacity hover:text-ink group-hover:opacity-100"
                >
                  Change
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      {picking && <ProductPicker item={item} onClose={() => setPicking(false)} />}
    </>
  )
}
