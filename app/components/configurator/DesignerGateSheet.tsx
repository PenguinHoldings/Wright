'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Sheet } from '@/components/ui'
import { useDesign } from '@/lib/design-store'
import { PASS_EGP_MONTH, UNLOCK_EGP, unlockPackage, wantPass } from '@/lib/pricing'
import { SignInSheet } from './SaveButton'

const egp = (n: number) => `EGP ${n.toLocaleString('en-US')}`

/**
 * Where the free designer stops: sign in for the first real room, unlock the package for every
 * room, a designer pass for more changes in words. Payments are not open — a press is recorded
 * and answered honestly.
 */
export default function DesignerGateSheet() {
  const gate = useDesign((s) => s.gate)
  const close = useDesign((s) => s.closeGate)
  const [pressed, setPressed] = useState(false)
  const onClose = () => { setPressed(false); close() }
  if (!gate) return null
  if (gate.code === 'signin') {
    return <SignInSheet open onClose={onClose} title="Sign in and your designer starts" after="then press Design this room" />
  }
  const rooms = gate.code === 'rooms'
  return (
    <Sheet
      open
      onClose={onClose}
      testId={`gate-${gate.code}`}
      title={rooms ? 'Your free rooms are designed' : 'Your free changes in words are used'}
      subtitle={rooms ? 'Unlock the package and your designer does every room.' : 'Swapping a piece by tapping it stays free.'}
    >
      <div className="space-y-3 px-5 pb-6">
        {pressed ? (
          <p data-testid="gate-thanks" className="text-[13.5px] leading-5 text-ink-soft">
            Payments aren’t open yet — you’re on the early list and we’ll write to you first.
            {rooms && <> Your <Link href="/package" className="font-medium text-ink underline underline-offset-2">package</Link> is open to you now, free.</>}
          </p>
        ) : (
          <button
            data-testid="gate-buy"
            onClick={() => { if (rooms) unlockPackage('rooms'); else wantPass('changes'); setPressed(true) }}
            className="tabular h-11 w-full rounded-full bg-ink text-[14px] font-medium text-panel"
          >
            {rooms ? `Unlock the package — ${egp(UNLOCK_EGP)}` : `Designer pass — ${egp(PASS_EGP_MONTH)} a month`}
          </button>
        )}
        <p className="text-[12px] leading-5 text-mute">
          {rooms ? 'Once per apartment: every room designed, the bill of quantities, the trade drawings, the buying plan and the stage checklists.' : 'Changes and redesigns without counting, for as long as you’re working on it. Cancel any time.'}
        </p>
      </div>
    </Sheet>
  )
}
