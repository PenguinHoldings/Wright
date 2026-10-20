/**
 * The Design Book — the product. Server-renderable (no hooks), used by /book and /s/[token].
 */
import {
  GRADE_LABEL, PRICE_SNAPSHOT, describeHousehold, entry, look as getLook, plan as getPlan, styleSummary, type Compiled,
} from '@wright/engine'
import PlanDrawing from '@/components/PlanDrawing'
import { posterFor } from '@/lib/share'
import { assetUrl } from '@/lib/assets'

const egp = (n: number) => `EGP ${Math.round(n).toLocaleString('en-US')}`
const egpShort = (n: number) => (n >= 1_000_000 ? `EGP ${(n / 1_000_000).toFixed(2)}M` : egp(n))
const qty = (n: number, unit: string) => `${Number.isInteger(n) ? n : n.toFixed(1)} ${unit === 'm2' || unit === 'm2 area' ? 'm²' : unit === 'lm' ? 'lm' : unit === 'piece' ? '' : unit}`.trim()

function Swatch({ id, className = 'h-10 w-10' }: { id: string; className?: string }) {
  const e = entry(id)
  const colors = e.material ? [e.material.color] : Object.values(e.model?.colors ?? {})
  return (
    <span className={`relative flex flex-none overflow-hidden rounded-lg ${className}`}>
      {colors.map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}
      {e.material?.texture && <span className="absolute inset-0 opacity-45 mix-blend-multiply" style={{ backgroundImage: `url(${assetUrl(`/textures/${e.material.texture}/diff.webp`)})`, backgroundSize: '200%' }} />}
      {e.image && <img src={e.image} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />}
    </span>
  )
}

function Estimate({ on }: { on: boolean }) {
  return on ? <span className="ml-1.5 rounded-full bg-inset px-1.5 py-0.5 text-[10.5px] font-medium text-mute">estimate</span> : null
}

function Section({ id, title, children, subtitle }: { id: string; title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="book-section border-t border-hairline py-10 first:border-t-0">
      <h2 className="text-[20px] font-semibold tracking-[-0.015em]">{title}</h2>
      {subtitle && <p className="mt-1 text-[13px] text-mute">{subtitle}</p>}
      <div className="mt-5">{children}</div>
    </section>
  )
}

export default function DesignBook({ c, renders = [], cover: still = null }: { c: Compiled; renders?: { roomId: string; url: string; mode: string }[]; cover?: string | null }) {
  const { spec, bom, resolved } = c
  const plan = getPlan(resolved.design.plan)
  const look = getLook(resolved.design.look)
  const mixed = new Set(resolved.rooms.map((r) => r.grade)).size > 1
  const trades = Object.entries(bom.byTrade).filter(([, v]) => v > 0)
  // A taste design is its own style: name and story come from the profile, not the nearest look.
  const summary = resolved.design.taste ? styleSummary(resolved.design) : null
  const title = summary?.name ?? look.name
  const story = summary ? summary.learned.join(' ') : look.story
  const drawn = plan.id.startsWith('custom-')
  // Their own design first: a render, else a still captured from their 3D, else the look's poster.
  const cover = renders[0]?.url ?? still ?? (summary || drawn ? null : posterFor(plan.id, look.id, 'reception'))

  return (
    <article data-testid="design-book" className="mx-auto max-w-[880px] px-5 pb-24 md:px-10">
      {/* Cover */}
      <header className="book-section pb-10 pt-6">
        <div className="overflow-hidden rounded-3xl bg-inset">
          {cover
            ? <img src={cover} alt={`${title} reception`} className="aspect-[16/10] w-full object-cover" />
            : <div className="grid aspect-[16/10] w-full place-items-center p-8"><PlanDrawing plan={plan} className="h-full w-full" /></div>}
        </div>
        <p className="mt-6 text-[12.5px] font-medium uppercase tracking-[0.08em] text-mute">Design Book</p>
        <h1 className="mt-1 text-[30px] font-semibold leading-tight tracking-[-0.025em] md:text-[38px]">{title} · {plan.name}</h1>
        <p className="mt-2 max-w-xl text-[15px] leading-6 text-ink-soft">{story}</p>
        {resolved.design.household && <p data-testid="book-household" className="mt-2 max-w-xl text-[13.5px] text-ink-soft">{describeHousehold(resolved.design.household, plan)}</p>}
        <dl className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          <div><dt className="text-[12px] text-mute">Estimated total</dt><dd data-testid="book-total" className="tabular mt-0.5 text-[20px] font-semibold">{egpShort(bom.total)}</dd></div>
          <div><dt className="text-[12px] text-mute">Grade</dt><dd data-testid="book-grade" className="mt-0.5 text-[15px] font-medium">{mixed ? 'Mixed' : GRADE_LABEL[resolved.design.grade]}</dd></div>
          <div><dt className="text-[12px] text-mute">Area</dt><dd className="tabular mt-0.5 text-[15px] font-medium">{Math.round(bom.area)} m² · {egp(bom.perM2)}/m²</dd></div>
          <div><dt className="text-[12px] text-mute">Real products</dt><dd className="tabular mt-0.5 text-[15px] font-medium">{Math.round((1 - bom.estimateShare) * 100)}% of the total</dd></div>
        </dl>
        <p className="mt-4 text-[12px] text-mute">Prices from retailer listings as of {PRICE_SNAPSHOT}. Lines marked “estimate” are not yet tied to a specific product.</p>
      </header>

      {renders.length > 0 && (
        <Section id="renders" title="Renders" subtitle="Photographs of this design, rendered from the 3D model">
          <div data-testid="book-renders" className="grid gap-3 md:grid-cols-2">
            {renders.map((r, i) => (
              <figure key={i}>
                <img src={r.url} alt="" className="aspect-[16/10] w-full rounded-2xl bg-inset object-cover" loading="lazy" />
                <figcaption className="mt-1 text-[12px] text-mute">{plan.rooms.find((x) => x.id === r.roomId)?.name}{r.mode === 'capture' ? ' · 3D capture' : ''}</figcaption>
              </figure>
            ))}
          </div>
        </Section>
      )}

      <Section id="plan" title="Plan" subtitle={plan.summary}>
        <div className="rounded-3xl bg-panel p-4 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
          <PlanDrawing plan={plan} className="mx-auto max-h-[420px] w-full" />
        </div>
      </Section>

      <Section id="summary" title="Where the money goes" subtitle="By trade, including labour and services estimates">
        <ul className="divide-y divide-hairline">
          {trades.map(([t, v]) => (
            <li key={t} className="flex items-center gap-3 py-2.5 text-[14px]">
              <span className="flex-1 text-ink-soft">{t}</span>
              <span className="hidden h-1.5 w-40 overflow-hidden rounded-full bg-inset md:block"><span className="block h-full rounded-full bg-ink" style={{ width: `${Math.max(2, (v / bom.total) * 100)}%` }} /></span>
              <span className="tabular w-32 text-right">{egp(v)}</span>
            </li>
          ))}
          <li className="flex py-3 text-[15px] font-semibold"><span className="flex-1">Total</span><span className="tabular">{egp(bom.total)}</span></li>
        </ul>
      </Section>

      <Section id="rooms" title="Room by room" subtitle="Finishes and furniture, with quantities">
        <div className="space-y-8">
          {spec.rooms.filter((r) => r.finishes.length || r.furniture.length).map((r) => (
            <div key={r.roomId} className="book-room">
              <div className="flex items-baseline gap-2">
                <h3 className="text-[16px] font-semibold">{r.name}</h3>
                <span className="tabular text-[12.5px] text-mute">{r.area.toFixed(1)} m² · {r.gradeLabel}</span>
              </div>
              <ul className="mt-3 divide-y divide-hairline rounded-2xl shadow-[inset_0_0_0_1px_var(--color-hairline)]">
                {r.finishes.map((f) => (
                  <li key={f.surface} className="flex items-center gap-3 px-3 py-2.5">
                    <Swatch id={f.catalogId} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] text-mute">{f.label}</p>
                      <p className="truncate text-[13.5px]">{f.name}<Estimate on={f.estimate} /></p>
                    </div>
                    <span className="tabular text-[12.5px] text-ink-soft">{qty(f.qty, f.unit)}</span>
                  </li>
                ))}
                {r.furniture.map((f) => (
                  <li key={f.slot + f.catalogId} className="flex items-center gap-3 px-3 py-2.5">
                    <Swatch id={f.catalogId} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] text-mute">{f.label}{f.count > 1 ? ` × ${f.count}` : ''} · {f.size}</p>
                      <p className="truncate text-[13.5px]">
                        {f.url ? <a href={f.url} target="_blank" rel="noreferrer" className="underline decoration-hairline underline-offset-2 hover:decoration-ink">{f.name}</a> : f.name}
                        <Estimate on={f.estimate} />
                      </p>
                    </div>
                    <span className="tabular text-[12.5px] text-ink-soft">{egp(f.price * f.count)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section id="bill" title="Bill of materials" subtitle="Every line, priced. Quantities include a tile waste allowance.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-mute"><th className="py-2 font-medium">Item</th><th className="py-2 text-right font-medium">Qty</th><th className="py-2 text-right font-medium">Unit price</th><th className="py-2 text-right font-medium">Total</th></tr>
            </thead>
            {trades.map(([t]) => (
              <tbody key={t} className="border-t border-hairline">
                <tr><td colSpan={4} className="pb-1 pt-4 text-[12px] font-medium uppercase tracking-[0.06em] text-mute">{t}</td></tr>
                {bom.lines.filter((l) => l.trade === t).map((l) => (
                  <tr key={l.id} className="align-top">
                    <td className="py-1.5 pr-3">{l.description}<Estimate on={l.estimate} />{l.retailer && <span className="text-mute"> · {l.retailer}</span>}</td>
                    <td className="tabular py-1.5 text-right text-ink-soft">{qty(l.qty, l.unit)}</td>
                    <td className="tabular py-1.5 text-right text-ink-soft">{egp(l.unitPrice)}</td>
                    <td className="tabular py-1.5 text-right">{egp(l.total)}</td>
                  </tr>
                ))}
              </tbody>
            ))}
            <tfoot><tr className="border-t border-ink text-[14px] font-semibold"><td className="py-3" colSpan={3}>Total</td><td className="tabular py-3 text-right">{egp(bom.total)}</td></tr></tfoot>
          </table>
        </div>
      </Section>

      <Section id="sequence" title="Sequence of works" subtitle="The order a good contractor follows — and what to check before each stage closes">
        <ol className="space-y-4">
          {spec.sequence.map((s) => (
            <li key={s.step} className="flex gap-4">
              <span className="tabular grid h-7 w-7 flex-none place-items-center rounded-full bg-inset text-[12px] font-medium">{s.step}</span>
              <div>
                <p className="text-[14px] font-medium">{s.title}</p>
                <p className="mt-0.5 text-[13px] text-ink-soft">{s.scope.join(' · ')}</p>
                <p className="mt-1 text-[12.5px] text-mute">Check: {s.checks.join(' · ')}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="quote" title="Contractor quote sheet" subtitle="Hand this to your contractor. They fill in the rates; you compare like for like.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead><tr className="text-left text-[12px] text-mute"><th className="py-2 font-medium">Scope</th><th className="py-2 text-right font-medium">Qty</th><th className="w-28 py-2 text-right font-medium">Rate</th><th className="w-28 py-2 text-right font-medium">Total</th></tr></thead>
            <tbody>
              {spec.quoteSheet.map((q, i) => (
                <tr key={i} className="border-t border-hairline">
                  <td className="py-2 pr-3">{q.scope}</td>
                  <td className="tabular py-2 text-right text-ink-soft">{qty(q.qty, q.unit)}</td>
                  <td className="py-2"><span className="ml-auto block h-5 w-20 border-b border-line" /></td>
                  <td className="py-2"><span className="ml-auto block h-5 w-20 border-b border-line" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="notes" title="Notes">
        <ul className="list-disc space-y-1.5 pl-5 text-[13px] text-ink-soft">
          {spec.notes.map((n) => <li key={n}>{n}</li>)}
          {!summary && look.rules.map((r) => <li key={r}>{look.name}: {r}</li>)}
          {summary && <li>Designed from your taste: every piece and finish was chosen from the whole catalogue for {summary.name.toLowerCase()}.</li>}
          <li className="no-print">For contractors: the <a href="/package" className="text-ink underline">Wright package</a> has the bill of quantities, trade drawings, buying plan and stage checklists.</li>
        </ul>
      </Section>
    </article>
  )
}
