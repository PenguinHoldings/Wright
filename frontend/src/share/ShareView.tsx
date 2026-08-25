/**
 * Public share view (Stage E) — a render shared by link. Presented in Wright's own quiet
 * shell (the same framed-figure treatment as the Renders tab), not a marketing billboard.
 * No auth, no app state; rendered directly from main.tsx for /s/<token>.
 */
import { useEffect, useState } from 'react'
import { getShare, type SharePublic } from './client'

export default function ShareView({ token }: { token: string }) {
  const [share, setShare] = useState<SharePublic | null | undefined>(undefined)

  useEffect(() => {
    void getShare(token).then(setShare)
  }, [token])

  return (
    <div className="min-h-screen w-screen bg-ground text-ink">
      <header className="flex items-center justify-between px-6 py-4 sm:px-8">
        <span className="text-[18px] font-semibold tracking-tight">Wright</span>
        <a
          href="/"
          className="rounded-md px-2.5 py-1 text-[12.5px] text-ink-soft transition-colors hover:bg-inset hover:text-ink"
        >
          Design your own space →
        </a>
      </header>

      <main className="mx-auto max-w-[760px] px-6 pb-24 pt-2 sm:px-8">
        {share === undefined && (
          <div className="py-24 text-center text-[13px] text-mute">Loading…</div>
        )}
        {share === null && (
          <div className="mt-6 rounded-xl border border-dashed border-line bg-panel/50 px-6 py-20 text-center">
            <p className="text-[14px] text-ink-soft">This link isn’t available.</p>
            <p className="mt-1 text-[12.5px] text-mute">It may have been removed by its owner.</p>
          </div>
        )}

        {share && (
          <>
            <figure className="overflow-hidden rounded-xl border border-hairline bg-panel shadow-sm">
              <img
                src={share.image_url}
                alt={share.title}
                referrerPolicy="no-referrer"
                className="block w-full object-cover"
              />
              <figcaption className="flex items-center justify-between gap-4 border-t border-hairline px-5 py-3.5">
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-medium text-ink">{share.title}</div>
                  {share.subtitle && (
                    <div className="mt-0.5 truncate font-data text-[11.5px] text-mute">{share.subtitle}</div>
                  )}
                </div>
                <span className="whitespace-nowrap font-data text-[11px] text-mute">
                  {new Date(share.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                </span>
              </figcaption>
            </figure>

            <div className="mt-6 flex items-center justify-between gap-4 rounded-xl border border-hairline bg-inset px-5 py-4">
              <div className="text-[13px] text-ink-soft">Designed in Wright — your apartment, in 3D.</div>
              <a
                href="/"
                className="whitespace-nowrap rounded-lg bg-ink px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-opacity hover:opacity-85"
              >
                Design your space
              </a>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
