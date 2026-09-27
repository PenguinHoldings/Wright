/**
 * The Wright package (REWORK.md §5): what contractors price from and the owner buys and checks by.
 * Bill of quantities (trade structure Egyptian contractors use, labour rates blank), the trade
 * drawings (A3), the buying plan (what, from whom, when) and the stage checklists.
 * Server-renderable; prints to PDF (drawings as A3 landscape pages).
 */
import { BOQ_TRADES, GRADE_LABEL, PRICE_SNAPSHOT, sequenceOfWorks, type Compiled, type WrightPackage as Pkg } from '@wright/engine'
import SheetView from './SheetView'

const egp = (n: number) => `EGP ${Math.round(n).toLocaleString('en-US')}`
const unit = (u: string) => (u === 'm2' ? 'm²' : u === 'm3' ? 'm³' : u)

export type PackageTab = 'boq' | 'drawings' | 'buying' | 'checklists'

export default function WrightPackage({ c, pkg, project, tab }: { c: Compiled; pkg: Pkg; project: string; tab: PackageTab | 'all' }) {
  // Every section is always rendered: on screen only the chosen tab shows; printing prints all.
  const vis = (t: PackageTab) => (tab === 'all' || tab === t ? '' : 'hidden print:block')
  const stages = sequenceOfWorks(c.resolved)
  const stageName = (n: number) => stages.find((s) => s.step === n)?.title ?? `Stage ${n}`
  return (
    <article data-testid="wright-package" className="mx-auto max-w-[1100px] px-4 pb-24 md:px-8">
      {(
        <section data-testid="pkg-boq" className={`pkg-section py-8 ${vis('boq')}`}>
          <h2 className="text-[20px] font-semibold tracking-[-0.015em]">Bill of quantities</h2>
          <p className="mt-1 max-w-3xl text-[13px] leading-5 text-mute">
            In the trade order contractors price by. Material prices are real products where named (dated {PRICE_SNAPSHOT}), estimates where marked. The labour column is blank on purpose: every contractor fills the same lines, so quotes compare like for like.
          </p>
          {BOQ_TRADES.filter((t) => pkg.boq.lines.some((l) => l.trade === t)).map((t) => (
            <div key={t} className="mt-6 break-inside-avoid">
              <div className="flex items-baseline justify-between border-b border-ink pb-1.5">
                <h3 className="text-[14px] font-semibold">{t}</h3>
                <span className="tabular text-[12.5px] text-ink-soft">materials {egp(pkg.boq.byTrade[t])}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-[12px] print:min-w-0 print:text-[10.5px]">
                  <thead className="text-mute">
                    <tr><th className="w-14 py-1.5 font-medium">Code</th><th className="py-1.5 font-medium">Item and specification</th><th className="w-20 py-1.5 text-right font-medium">Qty</th><th className="w-28 py-1.5 text-right font-medium">Material rate</th><th className="w-28 py-1.5 text-right font-medium">Material</th><th className="w-28 py-1.5 text-right font-medium">Labour rate</th></tr>
                  </thead>
                  <tbody>
                    {pkg.boq.lines.filter((l) => l.trade === t).map((l) => (
                      <tr key={l.code} data-testid="boq-line" className="border-t border-hairline align-top">
                        <td className="tabular py-2 text-mute">{l.code}</td>
                        <td className="py-2 pr-3"><span className="font-medium text-ink">{l.item}</span>{l.estimate && <span className="ml-1.5 rounded-full bg-inset px-1.5 py-0.5 text-[10px] text-mute">estimate</span>}<br /><span className="text-ink-soft">{l.spec}</span></td>
                        <td className="tabular py-2 text-right">{l.qty} {unit(l.unit)}</td>
                        <td className="tabular py-2 text-right">{egp(l.materialRate)}</td>
                        <td className="tabular py-2 text-right">{egp(l.materialTotal)}</td>
                        <td className="py-2 text-right"><span className="inline-block h-5 w-24 border-b border-line" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          <p className="tabular mt-6 border-t border-ink pt-2 text-right text-[14px] font-semibold">Materials {egp(pkg.boq.materialTotal)} <span className="font-normal text-mute">+ labour as quoted</span></p>
        </section>
      )}

      {(
        <section data-testid="pkg-drawings" className={`pkg-section py-8 ${vis('drawings')}`}>
          <h2 className="no-print text-[20px] font-semibold tracking-[-0.015em]">Drawings</h2>
          <p className="no-print mt-1 text-[13px] text-mute">A3 sheets for the trades. Print or save as PDF; each sheet is one page.</p>
          <div className="mt-5 space-y-6">
            {pkg.sheets.map((s, i) => (
              <div key={`${s.kind}-${i}`} className="sheet-page overflow-hidden rounded-2xl shadow-[inset_0_0_0_1px_var(--color-hairline)]">
                <SheetView sheet={s} project={project} sheetNo={i + 1} total={pkg.sheets.length} />
              </div>
            ))}
          </div>
        </section>
      )}

      {(
        <section data-testid="pkg-buying" className={`pkg-section py-8 ${vis('buying')}`}>
          <h2 className="text-[20px] font-semibold tracking-[-0.015em]">Buying plan</h2>
          <p className="mt-1 max-w-3xl text-[13px] leading-5 text-mute">Order at the stage shown so it is on site when the trade needs it. Prices dated {PRICE_SNAPSHOT}; lead times are typical for Cairo.</p>
          {[...new Set(pkg.buying.map((b) => b.orderAt))].map((stage) => (
            <div key={stage} className="mt-6 break-inside-avoid">
              <h3 className="border-b border-ink pb-1.5 text-[14px] font-semibold">Order during stage {stage} — {stageName(stage)}</h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-[12px] print:min-w-0 print:text-[10.5px]">
                  <tbody>
                    {pkg.buying.filter((b) => b.orderAt === stage).map((b, i) => (
                      <tr key={i} data-testid="buy-line" className="border-t border-hairline align-top">
                        <td className="w-28 py-2 text-mute">{b.category}</td>
                        <td className="py-2 pr-3"><span className="font-medium text-ink">{b.url ? <a href={b.url} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-2">{b.item}</a> : b.item}</span>{b.estimate && <span className="ml-1.5 rounded-full bg-inset px-1.5 py-0.5 text-[10px] text-mute">estimate</span>}<br /><span className="text-ink-soft">{b.from} · {b.leadTime} · needed by stage {b.neededBy}</span></td>
                        <td className="tabular w-24 py-2 text-right">{b.qty} {unit(b.unit)}</td>
                        <td className="tabular w-28 py-2 text-right">{egp(b.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>
      )}

      {(
        <section data-testid="pkg-checklists" className={`pkg-section py-8 ${vis('checklists')}`}>
          <h2 className="text-[20px] font-semibold tracking-[-0.015em]">Stage checklists</h2>
          <p className="mt-1 text-[13px] text-mute">Check (and photograph) every line before a stage is closed and the next trade starts — this is what stops work being redone.</p>
          <ol className="mt-5 grid gap-4 md:grid-cols-2">
            {pkg.checklists.map((cl) => (
              <li key={cl.step} className="break-inside-avoid rounded-2xl bg-panel p-4 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
                <p className="text-[13.5px] font-semibold">{cl.step}. {cl.title}</p>
                <ul className="mt-2 space-y-1.5">
                  {cl.items.map((it, i) => <li key={i} data-testid="check-item" className="flex gap-2 text-[12.5px] leading-5 text-ink-soft"><span className="mt-1 inline-block h-3 w-3 flex-none rounded-sm border border-line" />{it}</li>)}
                </ul>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-[12px] text-mute">Grade: {GRADE_LABEL[c.resolved.design.grade]} · {c.resolved.plan.name}</p>
        </section>
      )}
    </article>
  )
}
