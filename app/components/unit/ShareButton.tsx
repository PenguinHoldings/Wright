'use client'

import { Share } from 'lucide-react'
import { useState } from 'react'
import { track } from '@/lib/analytics'
import { t, type Lang } from '@/lib/i18n'

/** Share the plan: a short link to the read-only page, in the sender's language. */
export default function ShareButton({ lang, path, query, props }: { lang: Lang; path: string; query: Record<string, string>; props: Record<string, string> }) {
  const [done, setDone] = useState(false)
  const share = async () => {
    const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(query).filter(([, v]) => v)), shared: '1', lang })
    const url = `${window.location.origin}${path}?${q}`
    track('share', { ...props, lang })
    try {
      if (navigator.share) { await navigator.share({ url, title: document.title }); return }
    } catch { /* cancelled: fall back to copying */ }
    try { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2200) } catch { window.prompt('', url) }
  }
  return (
    <button data-testid="share" onClick={share} className="flex h-11 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium hover:bg-wash">
      <Share className="h-4 w-4" />{done ? t(lang, 'shared') : t(lang, 'share')}
    </button>
  )
}
