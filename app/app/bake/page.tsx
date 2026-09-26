'use client'

/**
 * Headless capture page: renders one design at an authored camera with no chrome, for the
 * poster pipeline (scripts/posters.mjs) and server-side capture workers.
 *   /bake?d=<share token>&room=<roomId>&cam=<cameraId>
 *   /bake?plan=…&look=…&grade=…[&room=…]
 */
import dynamic from 'next/dynamic'
import { compile, defaultDesign, type Grade } from '@wright/engine'
import { useMemo, useState, useSyncExternalStore } from 'react'
import { decodeDesign } from '@/lib/share'
import type { CameraView } from '@/viewer/Stage'

const Stage = dynamic(() => import('@/viewer/Stage'), { ssr: false })
const subscribe = () => () => {}

export default function Bake() {
  const client = useSyncExternalStore(subscribe, () => true, () => false)
  return client ? <BakeStage /> : null
}

function BakeStage() {
  const [q] = useState(() => new URLSearchParams(window.location.search))
  const design = useMemo(() => {
    const token = q.get('d')
    const decoded = token ? decodeDesign(token) : null
    return decoded ?? defaultDesign(q.get('plan') ?? 'compound-3br-165', q.get('look') ?? 'sand-linen', (q.get('grade') ?? 'super_lux') as Grade)
  }, [q])
  const model = useMemo(() => compile(design).scene, [design])
  const room = q.get('room')
  const view: CameraView = room ? { kind: 'room', roomId: room, cameraId: q.get('cam') ?? undefined } : { kind: 'overview' }
  const [ready, setReady] = useState(false)
  return (
    <main className="fixed inset-0 bg-ground">
      <Stage model={model} view={view} onReady={setReady} maxFps={30} />
      <div data-testid="status" className="sr-only">{ready ? 'ready' : 'loading'}</div>
    </main>
  )
}
