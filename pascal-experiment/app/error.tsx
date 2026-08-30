'use client'

import { RotateCcw } from 'lucide-react'

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid h-dvh place-items-center bg-ground px-6 text-ink">
      <div className="max-w-sm text-center">
        <p className="font-data text-[10px] uppercase tracking-[0.12em] text-brass">Workspace interrupted</p>
        <h1 className="mt-3 text-xl font-semibold tracking-tight">The editor did not finish opening.</h1>
        <p className="mt-2 text-[13px] leading-6 text-mute">Your locally saved experiment is still available. Retry the editor without clearing it.</p>
        <button onClick={reset} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass">
          <RotateCcw className="h-3.5 w-3.5" /> Retry editor
        </button>
      </div>
    </main>
  )
}
