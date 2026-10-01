'use client'

/**
 * Headless capture page: renders one design at an authored camera with no chrome, for the
 * poster pipeline (scripts/posters.mjs) and server-side capture workers.
 *   /bake?d=<share token>&room=<roomId>&cam=<cameraId>
 *   /bake?plan=…&look=…&grade=…[&room=…]
 *   /bake?plan=…&seed=<taste seed id>[&room=…]   (S3 starting-point images)
 */
import dynamic from 'next/dynamic'
import { compile, defaultDesign, SEEDS, tasteDesign, type Grade } from '@wright/engine'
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
    const plan = q.get('plan') ?? 'compound-3br-165'
    const grade = (q.get('grade') ?? 'super_lux') as Grade
    const seed = SEEDS.find((s) => s.id === q.get('seed'))
    if (seed) return tasteDesign(plan, seed.profile, grade)
    return decoded ?? defaultDesign(plan, q.get('look') ?? 'sand-linen', grade)
  }, [q])
  const model = useMemo(() => compile(design).scene, [design])
  const room = q.get('room')
  const view: CameraView = room ? { kind: 'room', roomId: room, cameraId: q.get('cam') ?? undefined } : { kind: 'overview' }
  const [ready, setReady] = useState(false)
  return (
    <main className="fixed inset-0 bg-ground">
      <Stage model={model} view={view} onReady={setReady} maxFps={30} photo={q.get('photo') === 'evening' ? 'evening' : q.has('photo')} />
      <div data-testid="status" className="sr-only">{ready ? 'ready' : 'loading'}</div>
    </main>
  )
}
