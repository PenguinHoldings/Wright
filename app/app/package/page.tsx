'use client'

import { buildPackage, styleSummary } from '@wright/engine'
import { Printer } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import Header from '@/components/flow/Header'
import WrightPackage, { type PackageTab } from '@/components/package/WrightPackage'
import { track } from '@/lib/analytics'
import { compiled, useDesign } from '@/lib/design-store'
import { UNLOCK_EGP, unlockPackage, useUnlocked } from '@/lib/pricing'
import PageSkeleton from '@/components/PageSkeleton'

const subscribe = () => () => {}
const TABS: [PackageTab, string][] = [['boq', 'Bill of quantities'], ['drawings', 'Drawings'], ['buying', 'Buying plan'], ['checklists', 'Checklists']]

export default function PackagePage() {
  const client = useSyncExternalStore(subscribe, () => true, () => false)
  return client ? <Package /> : <PageSkeleton step="The Wright package" />
}

function Package() {
  const design = useDesign((s) => s.design)
  if (!design) useDesign.getState().load()
  const d = useDesign.getState().design
  const c = useMemo(() => (d ? compiled(d) : null), [d])
  const pkg = useMemo(() => (c ? buildPackage(c.resolved) : null), [c])
  const [tab, setTab] = useState<PackageTab>('boq')
  const unlocked = useUnlocked()
  const [justUnlocked, setJustUnlocked] = useState(false)
  useEffect(() => { track('package_opened', { unlocked }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!c || !d || !pkg) {
    return <main className="min-h-dvh bg-ground"><Header /><p className="px-5 py-16 text-center text-[14px] text-mute">No design yet. <Link href="/start" className="text-ink underline">Start one</Link>.</p></main>
  }
  const style = d.taste ? styleSummary(d).name : c.resolved.look.name
  const project = `${style} · ${c.resolved.plan.name}`
  const unlock = () => { unlockPackage('package'); setJustUnlocked(true) }
  const print = () => {
    if (!unlocked) return unlock()
    track('package_printed', { tab })
    window.print() // every section prints, whatever tab is open
  }
  return (
    <main className="min-h-dvh bg-ground">
      <Header
        step="The Wright package"
        right={
          <div className="flex items-center gap-2">
            <Link href="/book" className="hidden h-9 items-center rounded-full px-3 text-[13px] text-ink-soft hover:text-ink sm:flex">Design Book</Link>
            <button data-testid="pkg-print" onClick={print} className="flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-[13px] font-medium text-panel"><Printer className="h-4 w-4" />Save as PDF</button>
          </div>
        }
      />
      <div className="no-print mx-auto max-w-[1100px] px-4 pt-6 md:px-8">
        <h1 className="text-[24px] font-semibold tracking-[-0.02em] md:text-[30px]">{project}</h1>
        <p className="mt-1 max-w-2xl text-[14px] text-ink-soft">Everything a contractor needs to price and build it, and everything you need to buy and check it.</p>
        <nav className="no-scrollbar mt-4 flex gap-1 overflow-x-auto rounded-full bg-inset p-1 text-[13px]">
          {TABS.map(([t, label]) => (
            <button key={t} data-testid={`pkg-tab-${t}`} onClick={() => setTab(t)} className={`h-9 flex-none rounded-full px-4 ${tab === t ? 'bg-panel text-ink shadow-sm' : 'text-mute'}`}>{label}</button>
          ))}
        </nav>
        {!unlocked && (
          <div data-testid="pkg-locked" className="mt-4 flex flex-col gap-3 rounded-2xl bg-panel p-4 shadow-[inset_0_0_0_1px_var(--color-hairline)] sm:flex-row sm:items-center">
            <p className="tabular min-w-0 flex-1 text-[13px] leading-5 text-ink-soft">
              <span className="font-medium text-ink">This is a sample of your package.</span> The full one has {pkg.boq.lines.length} priced lines, {pkg.sheets.length} drawings, {pkg.buying.length} things to buy and {pkg.checklists.length} checklists.
            </p>
            <button data-testid="pkg-unlock" onClick={unlock} className="tabular h-11 flex-none rounded-full bg-ink px-5 text-[13.5px] font-medium text-panel">Unlock the package — EGP {UNLOCK_EGP.toLocaleString('en-US')}</button>
          </div>
        )}
        {justUnlocked && <p data-testid="pkg-thanks" className="mt-4 rounded-2xl bg-inset px-4 py-3 text-[13px] leading-5 text-ink-soft">Payments aren’t open yet, so the package is yours free as an early user.</p>}
      </div>
      <WrightPackage c={c} pkg={pkg} project={project} tab={tab} locked={!unlocked} />
    </main>
  )
}
