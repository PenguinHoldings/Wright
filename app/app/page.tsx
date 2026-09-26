import { LOOKS, PLANS } from '@wright/engine'
import Link from 'next/link'
import Header from '@/components/flow/Header'
import { posterFor } from '@/lib/share'
import Track from '@/components/Track'

export default function Home() {
  const tiles = LOOKS.flatMap((l, i) => [
    { plan: PLANS[i % 2]!, look: l, room: 'reception' as const },
    { plan: PLANS[(i + 1) % 2]!, look: l, room: undefined },
  ])
  return (
    <main className="min-h-dvh bg-ground">
      <Track name="home_viewed" />
      <Header right={<><Link href="/designs" className="text-[13px] text-ink-soft hover:text-ink">Your designs</Link><Link href="/start" className="rounded-full bg-ink px-4 py-2 text-[13px] font-medium text-panel">Start</Link></>} />
      <section className="mx-auto max-w-6xl px-5 pb-10 pt-14 md:pt-20">
        <h1 className="max-w-3xl text-[34px] font-semibold leading-[1.08] tracking-[-0.03em] md:text-[56px]">Finish your apartment, designed and priced.</h1>
        <p className="mt-4 max-w-xl text-[16px] leading-7 text-ink-soft md:text-[18px]">Pick your unit and a look. Get a 3D design, a priced bill and a spec your contractor can quote.</p>
        <Link href="/start" data-testid="cta-start" className="mt-8 inline-flex h-12 items-center rounded-full bg-ink px-6 text-[15px] font-medium text-panel">Start with your apartment</Link>
      </section>
      <section aria-label="Designs" className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-5 pb-20 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <Link key={`${t.plan.id}-${t.look.id}-${t.room ?? 'o'}`} href={`/start/budget?plan=${t.plan.id}&look=${t.look.id}`} className="group">
            <div className="overflow-hidden rounded-2xl bg-inset">
              <img src={posterFor(t.plan.id, t.look.id, t.room)} alt={`${t.look.name}, ${t.plan.name}`} className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" loading="lazy" />
            </div>
            <p className="mt-2.5 text-[14px] font-medium">{t.look.name}</p>
            <p className="text-[12.5px] text-mute">{t.plan.name}</p>
          </Link>
        ))}
      </section>
    </main>
  )
}
