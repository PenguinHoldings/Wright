import { PLANS } from '@wright/engine'
import { ChevronLeft } from 'lucide-react'
import Link from 'next/link'
import PlanDrawing from '@/components/PlanDrawing'

/** Which apartment (branch `app`, design A3): the plans as drawings, labelled as a drawing set would. */
export default function StartUnit() {
  return (
    <main className="min-h-dvh bg-ground text-ink">
      <header className="flex items-center justify-between px-4 pt-[max(16px,env(safe-area-inset-top))]">
        <Link href="/" aria-label="Back" className="grid h-9 w-9 place-items-center rounded-lg border border-ink/20"><ChevronLeft className="h-[18px] w-[18px]" /></Link>
        <span className="plan-label text-ink-soft">Step 1 of 2 · Your apartment</span>
        <span className="w-9" />
      </header>
      <section className="mx-auto max-w-xl px-5 pb-10 pt-6">
        <h1 className="text-[26px] font-medium leading-tight tracking-[-0.015em]">Which apartment are you finishing?</h1>
        <p className="mt-2 text-[15px] leading-[1.5] text-ink-soft">The two most common new-compound layouts. Pick the closest.</p>
        <ul className="mt-6 flex flex-col gap-4">
          {PLANS.map((p) => {
            return (
              <li key={p.id}>
                <Link href={`/start/taste?plan=${p.id}`} data-testid={`unit-${p.id}`} className="block rounded-xl border border-ink/20 p-4 transition-colors hover:border-ink">
                  <PlanDrawing plan={p} className="aspect-[4/3] w-full" />
                  <p className="mt-3 text-[17px] font-medium">{p.name}</p>
                  <p className="mt-1 text-[13.5px] leading-5 text-ink-soft">{p.summary}</p>
                </Link>
              </li>
            )
          })}
        </ul>
        <Link href="/start/draw" data-testid="unit-draw" className="mt-4 flex items-center justify-between rounded-xl border border-dashed border-ink/30 px-4 py-3.5">
          <span>
            <span className="block text-[15px] font-medium">Different layout? Draw it</span>
            <span className="plan-label mt-0.5 block text-ink-soft">Rooms, doors, windows · about 5 min</span>
          </span>
          <span aria-hidden className="text-[18px]">→</span>
        </Link>
      </section>
    </main>
  )
}
