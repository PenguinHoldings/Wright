'use client'

import { Link2, Printer } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState, useSyncExternalStore } from 'react'
import DesignBook from '@/components/book/DesignBook'
import Header from '@/components/flow/Header'
import { compiled, useDesign } from '@/lib/design-store'
import { encodeDesign } from '@/lib/share'
import { useRenders } from '@/lib/renders'
import { coverFor } from '@/lib/cover'
import { track } from '@/lib/analytics'
import { useEffect } from 'react'
import PageSkeleton from '@/components/PageSkeleton'

const subscribe = () => () => {}

export default function BookPage() {
  const client = useSyncExternalStore(subscribe, () => true, () => false)
  if (!client) return <PageSkeleton />
  return <Book />
}

function Book() {
  const design = useDesign((s) => s.design)
  if (!design) useDesign.getState().load()
  const d = useDesign.getState().design
  const c = useMemo(() => (d ? compiled(d) : null), [d])
  const [copied, setCopied] = useState(false)
  useEffect(() => { track('book_opened', { look: d?.look ?? null }) }, [d?.look])
  const renders = useRenders((s) => s.items)
  if (!renders.length && typeof window !== 'undefined' && localStorage.getItem('wright.renders.v1')) useRenders.getState().hydrate()
  if (!c || !d) {
    return (
      <main className="min-h-dvh bg-ground"><Header /><p className="px-5 py-16 text-center text-[14px] text-mute">No design yet. <Link href="/start" className="text-ink underline">Start one</Link>.</p></main>
    )
  }
  const share = async () => {
    const url = `${window.location.origin}/s/${encodeDesign(d)}`
    track('share_created', { look: d.look, plan: d.plan })
    try {
      if (navigator.share) await navigator.share({ title: 'My Wright Design Book', url })
      else await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch { /* cancelled */ }
    setTimeout(() => setCopied(false), 2500)
  }
  void design
  return (
    <main className="min-h-dvh bg-ground">
      <Header
        right={
          <div className="flex items-center gap-2">
            <Link href="/design" className="hidden h-9 items-center rounded-full px-3 text-[13px] text-ink-soft hover:text-ink sm:flex">Back to 3D</Link>
            <Link href="/buy" data-testid="book-buy" className="flex h-9 items-center rounded-full bg-panel px-4 text-[13px] font-medium shadow-[inset_0_0_0_1px_var(--color-hairline)]">Buy</Link>
            <button data-testid="print" onClick={() => window.print()} aria-label="Save as PDF" className="grid h-9 w-9 place-items-center rounded-full bg-panel shadow-[inset_0_0_0_1px_var(--color-hairline)]"><Printer className="h-4 w-4" /></button>
            <button data-testid="share" onClick={share} className="flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-[13px] font-medium text-panel"><Link2 className="h-4 w-4" />{copied ? 'Link ready' : 'Share'}</button>
          </div>
        }
      />
      <DesignBook c={c} renders={renders.filter((r) => r.planId === d.plan && r.lookId === d.look).slice(0, 8)} cover={coverFor(d)} />
    </main>
  )
}
