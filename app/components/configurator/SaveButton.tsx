'use client'

import { Check, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { Sheet } from '@/components/ui'
import { track } from '@/lib/analytics'
import { canSave, sendMagicLink } from '@/lib/auth'
import { useDesign } from '@/lib/design-store'
import { saveDesign } from '@/lib/projects'
import { useRenders } from '@/lib/renders'

/** Save — the only place sign-in is asked for. */
export default function SaveButton() {
  const design = useDesign((s) => s.design)
  const [busy, setBusy] = useState(false)
  const [savedJson, setSavedJson] = useState<string | null>(null)
  const [signIn, setSignIn] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = !!design && JSON.stringify(design) !== savedJson
  const state = busy ? 'saving' : savedJson && !dirty ? 'saved' : 'idle'

  const save = async () => {
    if (!design) return
    setError(null)
    if (!(await canSave())) { setSignIn(true); return }
    setBusy(true)
    try {
      const renders = useRenders.getState().items.filter((r) => r.planId === design.plan && r.lookId === design.look)
      await saveDesign(design, renders)
      setSavedJson(JSON.stringify(design))
      track('design_saved', { plan: design.plan, look: design.look })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        data-testid="save"
        data-state={state}
        onClick={() => void save()}
        disabled={state !== 'idle'}
        className="pointer-events-auto flex h-10 flex-none items-center gap-1.5 rounded-full bg-panel/90 px-3.5 text-[13px] font-medium shadow-sm backdrop-blur"
      >
        {state === 'saving' ? <Loader2 className="h-4 w-4 animate-spin" /> : state === 'saved' ? <Check className="h-4 w-4" /> : null}
        {state === 'saved' ? 'Saved' : 'Save'}
      </button>
      {error && (
        <p role="alert" onClick={() => setError(null)} className="absolute inset-x-3 top-16 z-30 mx-auto max-w-md rounded-2xl bg-panel px-4 py-3 text-[12.5px] shadow-md">{error}</p>
      )}
      <SignInSheet open={signIn} onClose={() => setSignIn(false)} />
    </>
  )
}

export function SignInSheet({ open, onClose, title = 'Save your design', after = 'tap Save again once you’re back' }: { open: boolean; onClose: () => void; title?: string; after?: string }) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    setBusy(true)
    setError(null)
    try { await sendMagicLink(email.trim()); setSent(true) } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={title} subtitle="We’ll email you a sign-in link. No password." testId="signin-sheet">
      <div className="px-5 pb-6">
        {sent ? (
          <p className="text-[13.5px] leading-5 text-ink-soft">Check <span className="font-medium text-ink">{email}</span> for the link. Your design stays here while you do — {after}.</p>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void submit() }} className="space-y-3">
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" aria-label="Email" className="h-11 w-full rounded-xl bg-inset px-3.5 text-[14px] outline-none focus:ring-1 focus:ring-ink/30" />
            <button type="submit" disabled={busy || !email.includes('@')} className="h-11 w-full rounded-full bg-ink text-[14px] font-medium text-panel disabled:opacity-40">
              {busy ? 'Sending…' : 'Email me a link'}
            </button>
            {error && <p className="text-[12.5px] text-mute">{error}</p>}
          </form>
        )}
      </div>
    </Sheet>
  )
}
