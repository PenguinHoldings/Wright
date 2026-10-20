import { LOOKS, PLANS } from '@wright/engine'
import Link from 'next/link'
import { posterFor } from '@/lib/share'
import Track from '@/components/Track'

/** The landing (branch `app`, design A3): one room edge to edge, one line, one way in. */
export default function Home() {
  const plan = PLANS[0]!
  const look = LOOKS.find((l) => l.id === 'quiet-luxury') ?? LOOKS[0]!
  return (
    <main className="fixed inset-0 flex flex-col bg-ground text-ink">
      <Track name="home_viewed" />
      <div className="relative min-h-0 flex-1">
        <img src={posterFor(plan.id, look.id, 'reception')} alt={`A reception in ${plan.name.toLowerCase()}, designed with Wright`} className="absolute inset-0 h-full w-full object-cover" />
        <Link href="/designs" className="plan-label absolute right-4 top-[max(16px,env(safe-area-inset-top))] flex h-9 items-center rounded-lg bg-ground/85 px-3 backdrop-blur">Your designs</Link>
      </div>
      <section className="flex flex-col gap-3 px-5 pb-[max(22px,env(safe-area-inset-bottom))] pt-5">
        <div className="plan-label flex items-center gap-2 text-ink-soft">
          <span className="h-2.5 w-px bg-ink-soft" />
          <span className="h-px flex-1 bg-ink/25" />
          <span>Your apartment · room by room</span>
          <span className="h-px flex-1 bg-ink/25" />
          <span className="h-2.5 w-px bg-ink-soft" />
        </div>
        <h1 className="text-[28px] font-medium leading-[1.12] tracking-[-0.02em]">Your own designer for the apartment you’re finishing.</h1>
        <p className="text-[15px] leading-[1.5] text-ink-soft">Swipe six rooms you like. Your designer furnishes yours with pieces you can buy. Free to try.</p>
        <Link href="/start" data-testid="cta-start" className="mt-1 flex h-[52px] items-center justify-center gap-2 rounded-[10px] bg-ink text-[16px] font-medium text-ground">
          <span className="h-1.5 w-1.5 rounded-full bg-brass-light" />Start with your apartment
        </Link>
        <Link href="/privacy" className="plan-label self-center text-mute">Privacy</Link>
      </section>
    </main>
  )
}
