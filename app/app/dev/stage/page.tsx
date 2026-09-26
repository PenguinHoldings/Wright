'use client'

import dynamic from 'next/dynamic'
import { compile, defaultDesign, type Grade } from '@wright/engine'
import { useMemo, useState } from 'react'
import type { CameraView } from '@/viewer/Stage'

const Stage = dynamic(() => import('@/viewer/Stage'), { ssr: false })

export default function DevStage() {
  const params = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search)
  const [look] = useState(params.get('look') ?? 'sand-linen')
  const [plan] = useState(params.get('plan') ?? 'compound-3br-165')
  const [grade] = useState((params.get('grade') ?? 'super_lux') as Grade)
  const room = params.get('room')
  const view: CameraView = room ? { kind: 'room', roomId: room } : { kind: 'overview' }
  const model = useMemo(() => compile(defaultDesign(plan, look, grade)).scene, [plan, look, grade])
  const [ready, setReady] = useState(false)
  const [tapped, setTapped] = useState('')
  return (
    <main className="fixed inset-0 bg-ground">
      <Stage model={model} view={view} onReady={setReady} onTap={(t) => setTapped(JSON.stringify(t))} />
      <div data-testid="status" className="pointer-events-none absolute left-2 top-2 rounded bg-panel/90 px-2 py-1 text-[11px]">
        {ready ? 'ready' : 'loading'} {tapped}
      </div>
    </main>
  )
}
