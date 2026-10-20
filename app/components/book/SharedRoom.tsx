'use client'

import { plan as getPlan, type Design } from '@wright/engine'
import { Box } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { track } from '@/lib/analytics'
import { useDesign } from '@/lib/design-store'
import { forgetCurrentProject } from '@/lib/projects'

/**
 * What a friend sees from a shared room (branch `app`, design A3): the picture edge to edge, a
 * paper panel with a plan annotation, and the way to have their own designed.
 */
export default function SharedRoom({ image, title, subtitle, design }: { image: string; title: string; subtitle: string | null; design: Design | null }) {
  const router = useRouter()
  const open = () => {
    if (!design) return
    forgetCurrentProject()
    const s = useDesign.getState()
    s.open(design)
    const first = getPlan(design.plan).rooms.find((r) => r.type === 'reception')
    if (first) s.setView({ kind: 'room', roomId: first.id })
    track('share_3d_opened', { plan: design.plan })
    router.push('/design')
  }
  // "Reception, designed with Wright" → "Reception"; the place line is the apartment.
  const name = title.replace(/,\s*designed with Wright$/i, '')
  return (
    <main className="fixed inset-0 flex flex-col bg-ground text-ink">
      <div className="relative min-h-0 flex-1">
        <img data-testid="shared-image" src={image} alt={title} className="absolute inset-0 h-full w-full object-cover" />
        {design && (
          <button data-testid="shared-3d" onClick={open} className="plan-label absolute right-4 top-[max(16px,env(safe-area-inset-top))] flex h-9 items-center gap-2 rounded-lg bg-ground/85 px-3 backdrop-blur">
            <Box className="h-3.5 w-3.5" />View in 3D
          </button>
        )}
      </div>
      <section className="flex flex-col gap-2.5 px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-5">
        <div className="plan-label flex items-center gap-2 text-ink-soft">
          <span>Designed with Wright</span>
          <span className="h-px flex-1 bg-ink/25" />
          {subtitle && <span className="truncate">{subtitle}</span>}
        </div>
        <h1 className="text-[26px] font-medium leading-tight tracking-[-0.015em]">{name}</h1>
        <p className="text-[15px] leading-[1.5] text-ink-soft">Swipe six rooms you like and a designer furnishes yours, piece by piece, with things you can buy.</p>
        <Link data-testid="shared-start" href="/start" onClick={() => track('share_cta', { to: 'start' })}
          className="mt-2 flex h-[52px] items-center justify-center gap-2 rounded-[10px] bg-ink text-[16px] font-medium text-ground">
          <span className="h-1.5 w-1.5 rounded-full bg-brass-light" />Design my apartment — free
        </Link>
      </section>
    </main>
  )
}
