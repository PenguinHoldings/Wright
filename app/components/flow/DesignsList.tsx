'use client'

import { LOOKS } from '@wright/engine'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Swatches } from '@/components/ui'
import { authEnabled, canSave } from '@/lib/auth'
import { useDesign } from '@/lib/design-store'
import { listProjects, openProject, type ProjectSummary } from '@/lib/projects'
import { useRenders } from '@/lib/renders'

export default function DesignsList() {
  const router = useRouter()
  const [items, setItems] = useState<ProjectSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [signedOut, setSignedOut] = useState(false)

  useEffect(() => {
    void (async () => {
      if (!(await canSave())) { setSignedOut(true); return }
      try { setItems(await listProjects()) } catch (err) { setError((err as Error).message) }
    })()
  }, [])

  const open = async (id: string) => {
    try {
      const { design, renders } = await openProject(id)
      useDesign.getState().open(design)
      useRenders.getState().merge(renders)
      router.push('/design')
    } catch (err) {
      setError((err as Error).message)
    }
  }

  if (signedOut) return <p className="mt-4 text-[14px] text-ink-soft">Sign in from the Save button in a design to keep your designs here.</p>
  if (error) return <p role="alert" className="mt-4 text-[14px] text-ink-soft">{error}</p>
  if (!items) return <p className="mt-4 text-[14px] text-mute">Loading…</p>
  if (!items.length) {
    return (
      <p className="mt-4 text-[14px] text-ink-soft">
        Nothing saved yet. <Link href="/" className="underline">Start a design</Link>{authEnabled ? '' : ' and tap Save.'}
      </p>
    )
  }
  return (
    <ul data-testid="designs" className="mt-6 divide-y divide-hairline rounded-3xl bg-panel shadow-[inset_0_0_0_1px_var(--color-hairline)]">
      {items.map((p) => {
        const look = LOOKS.find((l) => l.name === p.name.split(' · ')[0])
        return (
          <li key={p.id}>
            <button data-testid="design-open" onClick={() => void open(p.id)} className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-inset/60">
              {look && <Swatches colors={look.palette.slice(0, 4).map((c) => c.hex)} className="h-5 w-5" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px] font-medium">{p.name}</span>
                <span className="block text-[12.5px] text-mute">Saved {new Date(p.updated_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span>
              </span>
              <span className="text-[13px] text-mute">Open</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

