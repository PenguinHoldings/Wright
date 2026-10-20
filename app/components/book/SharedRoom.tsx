'use client'

import { plan as getPlan, type Design } from '@wright/engine'
import { Box } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { track } from '@/lib/analytics'
import { useDesign } from '@/lib/design-store'
import { forgetCurrentProject } from '@/lib/projects'

/**
 * What a friend sees from a shared room (branch `app`): the picture first, then the home in 3D
 * and the way to have their own designed.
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
  return (
    <section className="mx-auto max-w-xl px-5 pb-16 pt-4">
      <img data-testid="shared-image" src={image} alt={title} className="w-full rounded-3xl bg-inset object-cover shadow-[0_2px_16px_rgba(28,27,25,0.10)]" />
      <h1 className="mt-6 text-[26px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
      {subtitle && <p className="mt-1 text-[14px] text-mute">{subtitle}</p>}
      <p className="mt-4 text-[15px] leading-6 text-ink-soft">Swipe a few rooms you like and a designer furnishes your apartment, room by room, with pieces you can buy.</p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Link data-testid="shared-start" href="/start" onClick={() => track('share_cta', { to: 'start' })} className="flex h-12 flex-1 items-center justify-center rounded-full bg-ink text-[15px] font-medium text-panel">Design my apartment — free</Link>
        {design && (
          <button data-testid="shared-3d" onClick={open} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-panel text-[15px] font-medium shadow-[inset_0_0_0_1px_var(--color-hairline)]">
            <Box className="h-4 w-4" />Walk around it in 3D
          </button>
        )}
      </div>
    </section>
  )
}
