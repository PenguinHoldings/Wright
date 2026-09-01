'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/auth-provider'
import WrightMark from '@/components/wright-mark'

export default function AuthCallbackPage() {
  const { ready, session } = useAuth()
  const router = useRouter()
  useEffect(() => { if (ready && session) router.replace('/') }, [ready, router, session])
  return <main className="grid min-h-dvh place-items-center bg-ground"><div className="flex items-center gap-3 text-[13px] text-mute"><WrightMark className="h-4 w-4 text-brass" />Finishing sign in…</div></main>
}
