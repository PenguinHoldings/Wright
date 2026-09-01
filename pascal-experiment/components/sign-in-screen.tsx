'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from './auth-provider'
import WrightMark from './wright-mark'

export default function SignInScreen() {
  const { ready, session, signInWithEmail, signInWithGoogle } = useAuth()
  const router = useRouter()
  const params = useSearchParams()
  const next = params.get('next')?.startsWith('/') ? params.get('next')! : '/'
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { if (ready && session) router.replace(next) }, [next, ready, router, session])

  const submit = async () => {
    if (!email.trim() || busy) return
    setBusy(true); setError(null)
    const message = await signInWithEmail(email.trim())
    setBusy(false)
    if (message) setError(message); else setSent(true)
  }

  return (
    <main className="grid min-h-dvh bg-ground px-6 text-ink lg:grid-cols-[1.08fr_.92fr]">
      <section className="flex min-h-[42vh] flex-col justify-between border-b border-hairline py-7 lg:min-h-dvh lg:border-b-0 lg:border-r lg:px-8 lg:py-9">
        <div className="flex items-center gap-2.5 text-[14px] font-semibold"><WrightMark className="h-4 w-4 text-brass" /> Wright</div>
        <div className="max-w-xl py-14 lg:py-0">
          <p className="font-data text-[10px] uppercase tracking-[0.16em] text-brass">Apartment fit-out, in one place</p>
          <h1 className="mt-5 text-[clamp(2.5rem,6vw,5.6rem)] font-medium leading-[.94] tracking-[-.055em]">Plan it.<br />See it.<br />Build it.</h1>
          <p className="mt-7 max-w-md text-[14px] leading-6 text-mute">Your measured home, real products, live costs and construction-ready decisions—kept in one model.</p>
        </div>
        <p className="font-data text-[10px] text-mute">WRIGHT · CAIRO</p>
      </section>

      <section className="flex items-center justify-center py-12 lg:py-0">
        <div className="w-full max-w-sm">
          <p className="text-[22px] font-semibold tracking-[-.025em]">Open your homes</p>
          <p className="mt-2 text-[13px] leading-5 text-mute">Continue with Google or receive a one-time link. No password to remember.</p>
          {sent ? (
            <div className="mt-7 rounded-xl border border-hairline bg-panel p-5 text-[13px] leading-5 text-ink-soft shadow-hairline">Check your inbox. We sent a sign-in link to <span className="font-medium text-ink">{email}</span>.</div>
          ) : (
            <div className="mt-7">
              <button onClick={() => void signInWithGoogle()} className="h-11 w-full rounded-lg border border-line bg-panel text-[13px] font-medium hover:bg-inset">Continue with Google</button>
              <div className="my-5 flex items-center gap-3 text-[10px] uppercase tracking-[.12em] text-mute"><span className="h-px flex-1 bg-hairline" />or<span className="h-px flex-1 bg-hairline" /></div>
              <label htmlFor="sign-in-email" className="mb-2 block text-[11px] text-ink-soft">Email address</label>
              <input id="sign-in-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void submit() }} placeholder="you@email.com" className="h-11 w-full rounded-lg border border-line bg-panel px-3 text-[13px] outline-none placeholder:text-mute focus:border-brass" />
              <button onClick={() => void submit()} disabled={busy || !email.trim()} className="mt-3 h-11 w-full rounded-lg bg-ink text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-40">{busy ? 'Sending…' : 'Continue with email'}</button>
              {error && <p role="alert" className="mt-3 text-[12px] text-destructive">{error}</p>}
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
