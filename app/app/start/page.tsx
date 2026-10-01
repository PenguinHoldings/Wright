import { PLANS } from '@wright/engine'
import Link from 'next/link'
import Header from '@/components/flow/Header'
import PlanDrawing from '@/components/PlanDrawing'

export default function StartUnit() {
  return (
    <main className="min-h-dvh bg-ground">
      <Header step="1 of 3 · Your apartment" />
      <section className="mx-auto max-w-4xl px-5 py-10">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em] md:text-[34px]">Which apartment are you finishing?</h1>
        <p className="mt-2 text-[15px] text-ink-soft">The two most common new-compound layouts — or draw your own in a few minutes.</p>
        <Link href="/start/draw" data-testid="unit-draw" className="mt-6 flex items-center justify-between gap-4 rounded-3xl bg-ink px-5 py-4 text-panel">
          <span>
            <span className="block text-[16px] font-semibold">Draw my apartment</span>
            <span className="block text-[13px] text-panel/70">Rooms, doors and windows on your phone · about 5 minutes</span>
          </span>
          <span aria-hidden className="text-[20px]">→</span>
        </Link>
        <ul className="mt-8 grid gap-4 md:grid-cols-2">
          {PLANS.map((p) => (
            <li key={p.id}>
              <Link href={`/start/taste?plan=${p.id}`} data-testid={`unit-${p.id}`} className="block rounded-3xl bg-panel p-5 shadow-[inset_0_0_0_1px_var(--color-hairline)] transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--color-ink)]">
                <PlanDrawing plan={p} className="aspect-[4/3] w-full" />
                <p className="mt-4 text-[16px] font-semibold">{p.name}</p>
                <p className="mt-0.5 text-[13px] text-mute">{p.summary}</p>
              </Link>
            </li>
          ))}
        </ul>
        <Link href="/start/reference" data-testid="start-reference" className="mt-6 flex items-center justify-between gap-4 rounded-3xl bg-panel px-5 py-4 shadow-[inset_0_0_0_1px_var(--color-hairline)] transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--color-ink)]">
          <span>
            <span className="block text-[16px] font-semibold">Start from a room you love</span>
            <span className="block text-[13px] text-mute">Pick a curated room — we lay it into your apartment in a second, every piece priced</span>
          </span>
          <span aria-hidden className="text-[20px]">→</span>
        </Link>
        <p className="mt-8 text-[13px] text-mute">Different layout? We&apos;re adding more compounds — for now, pick the closest.</p>
        <p className="mt-2 text-[13px] text-mute">
          Already know the look you want? <Link href={`/start/look?plan=${PLANS[0]!.id}`} data-testid="skip-to-looks" className="text-ink underline underline-offset-2">Pick a ready-made look</Link>
        </p>
      </section>
    </main>
  )
}
