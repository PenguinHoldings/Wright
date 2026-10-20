import { LOOKS, PLANS, plan as getPlan } from '@wright/engine'
import Link from 'next/link'
import Header from '@/components/flow/Header'
import { Swatches } from '@/components/ui'
import { posterFor } from '@/lib/share'
import TasteHelper from '@/components/flow/TasteHelper'
import Track from '@/components/Track'
import Warm3D from '@/components/Warm3D'

export default async function StartLook({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan: planId } = await searchParams
  const plan = PLANS.find((p) => p.id === planId) ?? getPlan(PLANS[0]!.id)
  return (
    <main className="min-h-dvh bg-ground">
      <Header step="2 of 3 · Look" />
      <Warm3D />
      <Track name="unit_chosen" props={{ plan: plan.id }} />
      <section className="mx-auto max-w-6xl px-5 py-10">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em] md:text-[34px]">Pick a look</h1>
        <p className="mt-2 text-[15px] text-ink-soft">Each one shown in your {plan.name.toLowerCase()}. You can switch any time.</p>
        <ul className="no-scrollbar -mx-5 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-4 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 lg:grid-cols-4">
          {LOOKS.map((l) => (
            <li key={l.id} className="w-[82vw] flex-none snap-center md:w-auto">
              <Link href={`/start/budget?plan=${plan.id}&look=${l.id}`} data-testid={`look-${l.id}`} className="group block">
                <div className="overflow-hidden rounded-3xl bg-inset">
                  <img src={posterFor(plan.id, l.id, 'reception')} alt={`${l.name} in the reception`} className="aspect-[3/4] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] md:aspect-[4/5]" />
                </div>
                <div className="mt-3 flex items-center gap-2.5">
                  <Swatches colors={l.palette.slice(0, 5).map((p) => p.hex)} className="h-5 w-5" />
                  <p className="text-[16px] font-semibold">{l.name}</p>
                  <p className="text-[13px] text-mute">{l.subtitle}</p>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[13px] leading-5 text-ink-soft">{l.story}</p>
              </Link>
            </li>
          ))}
        </ul>
        <TasteHelper planId={plan.id} />
      </section>
    </main>
  )
}
