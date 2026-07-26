/**
 * Build tab — the terminal state of a project, and the point of the whole product.
 *
 * Every other tab shows a projection of the model: the viewport shows it, the Bill prices it,
 * the Drawings issue it. This one asks the buyer to commit to it, and it can only do that
 * honestly because everything on the page is derived from the same scene — the contract value
 * IS the live bill, the programme IS the scope of work with durations, and the documents are
 * the ones already generated.
 *
 * What is NOT here, on purpose: any payment field. Reserving a build locks the specification
 * and schedules the crew. No card is taken in the app and the copy says so.
 */
import { useMemo, useState } from 'react'
import { useScene } from '../scene/store'
import { getAsset } from '../scene/asset-catalog'
import { renderSet, type ProductLookup } from '../drawings/sheets'
import { useBill } from '../sourcing/bill'
import { useShopDrawer } from '../sourcing/shop-drawer-store'
import { scopeOfWork, scopeItemCount } from '../sourcing/scope'
import { programmeFor, jobReference, DEPOSIT_RATE, type ProgrammePhase } from '../sourcing/programme'
import { useBuildOrder } from '../sourcing/build-order'
import { fmtMoney } from '../sourcing/finishes'
import { useStage } from './stage'

const lookup: ProductLookup = (assetKey) => {
  const asset = getAsset(assetKey)
  if (!asset) return undefined
  return { name: asset.name, retailer: asset.retailer, price_egp: asset.price_egp }
}

const fmtDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export default function BuildTab() {
  const scene = useScene((s) => s.scene)
  const bill = useBill()
  const setTab = useStage((s) => s.setTab)
  const openSpec = useShopDrawer((s) => s.openSpec)
  const order = useBuildOrder((s) => s.order)
  const reserve = useBuildOrder((s) => s.reserve)
  const cancel = useBuildOrder((s) => s.cancel)
  const [confirming, setConfirming] = useState(false)

  const milestones = useMemo(() => scopeOfWork(scene), [scene])
  // The programme is dated from today; pinning the start keeps the dates stable while the
  // user reads the page instead of drifting with every re-render.
  const [start] = useState(() => new Date())
  const programme = useMemo(() => programmeFor(scene, start), [scene, start])
  const sheets = useMemo(() => renderSet(scene, lookup), [scene])

  const deposit = Math.round(bill.total * DEPOSIT_RATE)
  const reference = jobReference(scene)
  const ready = bill.total > 0 && milestones.length > 0

  return (
    <div className="h-full overflow-y-auto bg-ground">
      <div className="mx-auto max-w-[880px] px-8 py-10">
        <header className="border-b border-hairline pb-6">
          <h1 className="text-[22px] font-medium tracking-tight text-ink">Build</h1>
          <p className="mt-1 max-w-[620px] text-[13px] text-mute">
            The specification, the programme and the price, compiled from this project. Wright
            procures the materials, schedules the trades, and verifies every milestone against
            the drawings before it is signed off.
          </p>
        </header>

        {!ready ? (
          <div className="mt-10 rounded-xl border border-dashed border-line bg-panel/50 px-6 py-16 text-center">
            <p className="text-[14px] text-ink-soft">Nothing to build yet.</p>
            <p className="mt-1 text-[12.5px] text-mute">Finish the design — the scope, programme and price assemble themselves.</p>
          </div>
        ) : order ? (
          <Reserved onCancel={cancel} programme={programme} />
        ) : (
          <>
            {/* The headline: one number, one duration. Everything below justifies these two. */}
            <section className="mt-8 rounded-xl border border-hairline bg-panel px-7 py-6 shadow-sm">
              <div className="flex flex-wrap items-end justify-between gap-6">
                <div>
                  <p className="font-data text-[11px] uppercase tracking-wider text-mute">{reference} · {scene.name}</p>
                  <p className="mt-2 font-data text-[30px] font-medium leading-none tracking-tight text-ink">
                    {bill.approx && <span className="text-mute">~</span>}{fmtMoney(bill.total)}
                  </p>
                  <p className="mt-2 text-[12.5px] text-mute">Materials, furniture and works — the full fit-out.</p>
                </div>
                <div className="text-right">
                  <p className="font-data text-[20px] font-medium text-ink">{programme.weeks} weeks</p>
                  <p className="mt-1 text-[12.5px] text-mute">Complete by {fmtDate(programme.completesOn)}</p>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-hairline bg-hairline sm:grid-cols-3">
                <Tile label="Materials & finishes" value={fmtMoney(bill.finishesTotal)} sub={plural(bill.finishes.length, 'measured line')} />
                <Tile label="Furniture" value={fmtMoney(bill.furnitureTotal)} sub={plural(bill.furniture.length, 'item')} />
                <Tile label="Works" value={plural(scopeItemCount(milestones), 'item')} sub={plural(milestones.length, 'milestone')} />
              </div>
            </section>

            {/* Where the drawing set earns its place in the transaction: it is not a tab you
                happen to visit, it is a document that gets issued with the contract. */}
            <Section title="Issued with this contract">
              <div className="overflow-hidden rounded-xl border border-hairline bg-panel">
                <DocRow
                  title="Construction drawing set"
                  detail={`${plural(sheets.length, 'sheet')} · A3 · 1:50`}
                  onOpen={() => setTab('drawings')}
                />
                <DocRow
                  title="Bill of materials"
                  detail={`${plural(bill.finishes.length + bill.furniture.length, 'priced line')} · real Cairo retailers`}
                  onOpen={() => setTab('bill')}
                />
                <DocRow
                  title="Scope of work & acceptance criteria"
                  detail={`${plural(scopeItemCount(milestones), 'work item')} · ${plural(milestones.length, 'milestone')}`}
                  onOpen={openSpec}
                />
              </div>
            </Section>

            <Section title="Programme">
              <div className="overflow-hidden rounded-xl border border-hairline bg-panel">
                {programme.phases.map((p) => (
                  <PhaseRow key={p.milestone.id} phase={p} totalDays={programme.totalDays} />
                ))}
              </div>
              <p className="mt-2.5 text-[11.5px] text-mute">
                Durations are estimates against measured quantities, at a six-day working week.
                Sequence is fixed — a trade cannot start until the one before it is signed off.
              </p>
            </Section>

            <section className="mt-9 rounded-xl border border-brass/40 bg-gold-wash px-7 py-6">
              <div className="flex flex-wrap items-end justify-between gap-6">
                <div className="max-w-[430px]">
                  <p className="text-[14px] font-medium text-ink">Reserve this build</p>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">
                    Locks the specification at this price, assigns a Wright site lead, and books
                    the trades in sequence. A deposit of {Math.round(DEPOSIT_RATE * 100)}% mobilises
                    the crew and places the material orders — <strong className="font-medium">no
                    payment is taken in the app</strong>, and each milestone is released only after
                    you approve it against the drawings.
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-data text-[11px] uppercase tracking-wider text-mute">Deposit</p>
                  <p className="mt-1 font-data text-[20px] font-medium text-ink">{fmtMoney(deposit)}</p>
                  {confirming ? (
                    <div className="mt-3 flex gap-2">
                      <button
                        onClick={() =>
                          reserve({
                            reference,
                            total: bill.total,
                            deposit,
                            completesOn: programme.completesOn.toISOString(),
                          })
                        }
                        className="rounded-lg bg-ink px-4 py-2 text-[13px] font-medium text-white transition-opacity hover:opacity-90"
                      >
                        Confirm — {fmtMoney(bill.total)}
                      </button>
                      <button
                        onClick={() => setConfirming(false)}
                        className="rounded-lg border border-hairline bg-panel px-3 py-2 text-[13px] text-ink-soft transition-colors hover:text-ink"
                      >
                        Back
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirming(true)}
                      className="mt-3 rounded-lg bg-ink px-5 py-2.5 text-[13px] font-medium text-white transition-opacity hover:opacity-90"
                    >
                      Build this
                    </button>
                  )}
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  )
}

/** Post-commit state: the project stops being a design and starts being a job with dates. */
function Reserved({ onCancel, programme }: { onCancel: () => void; programme: ReturnType<typeof programmeFor> }) {
  const order = useBuildOrder((s) => s.order)!
  const first = programme.phases[0]

  return (
    <>
      <section className="mt-8 rounded-xl border border-brass/40 bg-gold-wash px-7 py-6">
        <p className="font-data text-[11px] uppercase tracking-wider text-brass">Reserved · {order.reference}</p>
        <p className="mt-2 text-[16px] font-medium text-ink">Your build is scheduled.</p>
        <p className="mt-1.5 max-w-[560px] text-[12.5px] leading-relaxed text-ink-soft">
          The specification is locked at {fmtMoney(order.total)}. A Wright site lead has been
          assigned and the trades are booked in sequence
          {first ? <> — {first.milestone.title.toLowerCase()} starts first</> : null}. Completion
          expected {fmtDate(new Date(order.completesOn))}.
        </p>
      </section>

      <Section title="What happens next">
        <ol className="overflow-hidden rounded-xl border border-hairline bg-panel">
          <NextRow n={1} title="Deposit invoice" detail={`${fmtMoney(order.deposit)} — issued by Wright, paid outside the app. Material orders are placed on receipt.`} />
          <NextRow n={2} title="Site survey" detail="Your site lead measures against the drawings and flags any deviation before work starts." />
          <NextRow n={3} title="Milestone verification" detail="Each phase is photographed and checked against the issued sheets. You approve before the next trade mobilises." />
          <NextRow n={4} title="Handover" detail="Snagging list closed out against the scope's acceptance criteria, then final release." />
        </ol>
      </Section>

      <button
        onClick={onCancel}
        className="mt-8 text-[12.5px] text-mute underline-offset-4 transition-colors hover:text-ink hover:underline"
      >
        Cancel this reservation
      </button>
    </>
  )
}

function PhaseRow({ phase, totalDays }: { phase: ProgrammePhase; totalDays: number }) {
  const pct = (n: number) => `${(n / totalDays) * 100}%`
  return (
    <div className="border-b border-hairline px-4 py-3.5 last:border-b-0">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-[13px] text-ink">
          {phase.milestone.title}
          {phase.structural && (
            <span className="ml-2 rounded border border-brass/50 px-1.5 py-0.5 align-middle text-[10px] uppercase tracking-wide text-brass">
              Engineer sign-off
            </span>
          )}
        </p>
        <p className="shrink-0 font-data text-[11.5px] text-mute">
          {phase.days} days · ends {fmtDate(phase.endsOn)}
        </p>
      </div>
      {/* A Gantt bar in one line: offset by what comes before, width by its own duration. */}
      <div className="mt-2 h-1.5 w-full rounded-full bg-inset">
        <div
          className="h-1.5 rounded-full bg-brass/70"
          style={{ marginLeft: pct(phase.startDay), width: pct(phase.days) }}
        />
      </div>
      <p className="mt-1.5 text-[11.5px] text-mute">
        {plural(phase.milestone.items.length, 'work item')} · verified against the issued drawings
      </p>
    </div>
  )
}

function DocRow({ title, detail, onOpen }: { title: string; detail: string; onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      className="flex w-full items-center justify-between gap-4 border-b border-hairline px-4 py-3.5 text-left transition-colors last:border-b-0 hover:bg-inset/50"
    >
      <span>
        <span className="block text-[13px] text-ink">{title}</span>
        <span className="mt-0.5 block font-data text-[11.5px] text-mute">{detail}</span>
      </span>
      <span className="shrink-0 text-[12px] text-brass">Open</span>
    </button>
  )
}

function NextRow({ n, title, detail }: { n: number; title: string; detail: string }) {
  return (
    <li className="flex gap-3.5 border-b border-hairline px-4 py-3.5 last:border-b-0">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-inset font-data text-[11px] text-ink-soft">{n}</span>
      <span>
        <span className="block text-[13px] text-ink">{title}</span>
        <span className="mt-0.5 block text-[12px] leading-relaxed text-mute">{detail}</span>
      </span>
    </li>
  )
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="bg-panel px-4 py-3.5">
      <p className="text-[11.5px] text-mute">{label}</p>
      <p className="mt-1 font-data text-[14.5px] text-ink">{value}</p>
      <p className="mt-0.5 text-[11.5px] text-mute">{sub}</p>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="mb-3 text-[12px] font-medium uppercase tracking-wider text-mute">{title}</h2>
      {children}
    </section>
  )
}
