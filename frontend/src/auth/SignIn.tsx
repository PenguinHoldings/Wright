/**
 * Sign-in screen — shown only when auth is enabled (Supabase env set) and there's no session.
 * Google + email magic-link, no passwords. Wright's light instrument shell.
 */
import { useState } from 'react'
import { useAuth } from './store'

export default function SignIn() {
  const signInWithEmail = useAuth((s) => s.signInWithEmail)
  const signInWithGoogle = useAuth((s) => s.signInWithGoogle)
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async () => {
    if (!email.trim() || busy) return
    setBusy(true)
    setErr(null)
    const { error } = await signInWithEmail(email.trim())
    setBusy(false)
    if (error) setErr(error)
    else setSent(true)
  }

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-ground text-ink">
      <div className="w-full max-w-[360px] px-6">
        <div className="mb-7">
          <div className="text-[22px] font-semibold tracking-tight">Welcome to Wright</div>
          <div className="text-[22px] font-semibold leading-tight tracking-tight text-mute">
            design your space, for real
          </div>
        </div>

        {sent ? (
          <div className="rounded-xl border border-hairline bg-panel p-5 text-[13.5px] leading-relaxed text-ink-soft shadow-sm">
            Check your inbox — we sent a sign-in link to{' '}
            <span className="font-medium text-ink">{email}</span>.
          </div>
        ) : (
          <>
            <button
              onClick={() => void signInWithGoogle()}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-line bg-panel px-4 py-2.5 text-[14px] font-medium text-ink transition-colors hover:bg-inset"
            >
              Continue with Google
            </button>

            <div className="my-4 flex items-center gap-3 text-[12px] text-mute">
              <span className="h-px flex-1 bg-hairline" />or<span className="h-px flex-1 bg-hairline" />
            </div>

            <label className="mb-1.5 block text-[10.5px] uppercase tracking-wide text-mute">Email</label>
            <input
              value={email}
              type="email"
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void submit() }}
              placeholder="you@email.com"
              className="mb-3 w-full rounded-lg border border-line bg-panel px-3 py-2.5 text-[13.5px] text-ink outline-none placeholder-mute transition-colors focus:border-brass"
            />
            <button
              onClick={() => void submit()}
              disabled={busy || !email.trim()}
              className="w-full rounded-lg bg-brass px-4 py-2.5 text-[14px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? 'Sending…' : 'Continue with email'}
            </button>

            {err && <div className="mt-3 text-[12.5px]" style={{ color: '#A5453B' }}>{err}</div>}
            <div className="mt-4 text-center text-[12px] text-mute">
              We'll email you a one-time link. No password needed.
            </div>
          </>
        )}
      </div>
    </div>
  )
}
