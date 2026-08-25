/**
 * Public share view (Stage E) — the mobile-first billboard a stranger opens from a link.
 * One render, the room label, one CTA back into the funnel. No auth, no app state; rendered
 * directly from main.tsx for /s/<token> so it never touches the workspace or the auth gate.
 */
import { useEffect, useState } from 'react'
import { getShare, type SharePublic } from './client'

export default function ShareView({ token }: { token: string }) {
  const [share, setShare] = useState<SharePublic | null | undefined>(undefined)

  useEffect(() => {
    void getShare(token).then(setShare)
  }, [token])

  return (
    <div className="flex min-h-screen w-screen flex-col items-center bg-ground text-ink">
      <div className="w-full max-w-[460px] px-4 py-6">
        <div className="mb-4 text-[15px] font-semibold tracking-tight">Wright</div>

        {share === undefined && <div className="py-20 text-center text-[13px] text-mute">Loading…</div>}
        {share === null && (
          <div className="py-20 text-center text-[13px] text-mute">This link isn't available.</div>
        )}

        {share && (
          <>
            <div className="overflow-hidden rounded-2xl border border-hairline bg-panel shadow-sm">
              <img
                src={share.image_url}
                alt={share.title}
                referrerPolicy="no-referrer"
                className="w-full object-cover"
              />
              <div className="px-4 py-3.5">
                <div className="text-[15px] font-semibold tracking-tight">{share.title}</div>
                {share.subtitle && <div className="mt-0.5 text-[12.5px] text-mute">{share.subtitle}</div>}
              </div>
            </div>

            <a
              href="/"
              className="mt-4 block rounded-xl bg-brass px-4 py-3 text-center text-[14px] font-semibold text-white transition-opacity hover:opacity-90"
            >
              Design your own room — free
            </a>
            <div className="mt-3 text-center text-[11.5px] text-mute">Made with Wright</div>
          </>
        )}
      </div>
    </div>
  )
}
