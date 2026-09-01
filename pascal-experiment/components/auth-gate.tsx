'use client'

import { useEffect, type ReactNode } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { authEnabled } from '@/lib/supabase'
import { useAuth } from './auth-provider'
import WrightMark from './wright-mark'

export default function AuthGate({ children }: { children: ReactNode }) {
  const { ready, session } = useAuth()
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    if (authEnabled && ready && !session) router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`)
  }, [pathname, ready, router, session])

  if (!authEnabled || (ready && session)) return children
  return (
    <main className="grid min-h-dvh place-items-center bg-ground text-ink">
      <div className="flex items-center gap-3 text-[13px] text-mute">
        <span className="grid h-8 w-8 place-items-center rounded-lg border border-line bg-panel text-brass shadow-hairline"><WrightMark className="h-4 w-4" /></span>
        {ready ? 'Opening sign in…' : 'Opening Wright…'}
      </div>
    </main>
  )
}
