'use client'

/**
 * The room in 3D (docs/goal-unit-3d.md): the light viewer drawing the plan the page priced, with the
 * page's choices on. Loaded only when the 3D tab opens. A tap on a piece, the floor, a wall, the
 * ceiling or the door opens that decision.
 */
import dynamic from 'next/dynamic'
import { useMemo, useState } from 'react'
import { t, type Lang } from '@/lib/i18n'
import type { Choices } from '@wright/engine/unit-types'
import { applyChoices, type RoomScene } from '@wright/engine/unit-scene'
import type { NodeTarget } from '@/viewer/to-pascal'

const Stage = dynamic(() => import('@/viewer/lite/LiteStage'), { ssr: false })

export interface Room3DProps {
  lang: Lang
  scene: RoomScene
  choices: Choices
  /** The decision a tap points at (`<room>.<kind>`). */
  onPick: (key: string) => void
}

export default function Room3D({ lang, scene, choices, onPick }: Room3DProps) {
  const model = useMemo(() => applyChoices(scene, choices), [scene, choices])
  const view = useMemo(() => ({ kind: 'room' as const, roomId: scene.roomId }), [scene.roomId])
  const [arriving, setArriving] = useState<[number, number]>([0, 0])
  const tap = (target: NodeTarget) => {
    const kind = target.kind === 'item' ? target.slot : target.kind === 'wall' ? 'colour' : target.kind === 'fixture' ? null : target.kind
    if (kind) onPick(`${scene.roomId}.${kind}`)
  }
  return (
    <div>
      <div data-testid="room-3d" className="relative mt-3 aspect-[4/5] w-full overflow-hidden rounded-xl bg-wash sm:aspect-[16/10]" style={{ direction: 'ltr' }}>
        <Stage model={model} view={view} onTap={tap} onArriving={(d, n) => setArriving([d, n])} />
        {arriving[0] < arriving[1] && (
          <span className="pointer-events-none absolute bottom-2 start-2 rounded-full bg-page/95 px-2.5 py-1 text-[12px] text-sub">
            {t(lang, 'view3dLoading')} <bdi className="tabular">{arriving[0]}/{arriving[1]}</bdi>
          </span>
        )}
      </div>
      <p className="mt-2 text-[12.5px] text-sub">{t(lang, 'view3dNote')}</p>
    </div>
  )
}
