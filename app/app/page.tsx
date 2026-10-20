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
        <h1 className="max-w-3xl text-[34px] font-semibold leading-[1.08] tracking-[-0.03em] md:text-[56px]">Your own designer for the apartment you’re finishing.</h1>
        <p className="mt-4 max-w-xl text-[16px] leading-7 text-ink-soft md:text-[18px]">Swipe a few rooms you like and your designer furnishes your apartment, room by room, with pieces you can buy. Free to try.</p>
        <Link href="/start" data-testid="cta-start" className="mt-8 inline-flex h-12 items-center rounded-full bg-ink px-6 text-[15px] font-medium text-panel">Start with your apartment</Link>
      </section>
      <ol aria-label="How it works" className="mx-auto grid max-w-6xl gap-3 px-5 pb-12 sm:grid-cols-3">
        {[['Your apartment', 'Pick your layout or draw it in five minutes.'], ['Your taste', 'Swipe a few rooms: keep what you like, pass on the rest.'], ['Room by room', 'Your designer does the room; swap pieces, say what to change, share it.']].map(([title, line], i) => (
          <li key={title} className="rounded-2xl bg-panel p-4 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
            <p className="tabular text-[12px] text-mute">{i + 1}</p>
            <p className="mt-1 text-[15px] font-semibold">{title}</p>
            <p className="mt-0.5 text-[13px] leading-5 text-ink-soft">{line}</p>
          </li>
        ))}
      </ol>
      <section aria-label="Designs" className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-5 pb-20 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <Link key={`${t.plan.id}-${t.look.id}-${t.room ?? 'o'}`} href="/start" className="group">
            <div className="overflow-hidden rounded-2xl bg-inset">
              <img src={posterFor(t.plan.id, t.look.id, t.room)} alt={`${t.plan.name}, ${t.room ? 'the reception' : 'the whole home'}`} className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" loading="lazy" />
            </div>
            <p className="mt-2.5 text-[14px] font-medium">{t.plan.name}</p>
            <p className="text-[12.5px] text-mute">{t.room ? 'The reception' : 'The whole home'}</p>
          </Link>
        ))}
      </section>
      <footer className="mx-auto max-w-6xl px-5 pb-10 text-[12.5px] text-mute"><Link href="/privacy" className="underline">Privacy</Link></footer>
    </main>
  )
}
