'use client'

import { useThree } from '@react-three/fiber'
import type { SceneModel } from '@wright/engine'
import { useEffect } from 'react'
import { Vector3 } from 'three'

/**
 * Test-only (`?e2e=1`): exposes `window.__wright.project(itemId)` → CSS pixel position of an
 * item on the canvas, so end-to-end tests can tap real 3D objects, and `lookAt(eye, target)`
 * (plan metres: x, y, height) to stand anywhere and look at anything for a visual check.
 */
export default function E2EProbe({ model }: { model: SceneModel }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const gl = useThree((s) => s.gl)
  const controls = useThree((s) => s.controls) as { setLookAt?: (...n: (number | boolean)[]) => unknown } | null
  useEffect(() => {
    const w = window as unknown as { __wright?: Record<string, unknown> }
    w.__wright = {
      ...(w.__wright ?? {}),
      project: (itemId: string) => {
        const item = model.items.find((i) => i.id === itemId)
        if (!item) return null
        const lift = item.slot === 'rug' ? 0.02 : Math.min(0.45, item.dims.h * 0.6)
        const v = new Vector3(item.at[0], item.elevation + lift, -item.at[1]).project(camera)
        const rect = (gl.domElement as HTMLCanvasElement).getBoundingClientRect()
        return { x: rect.left + ((v.x + 1) / 2) * size.width, y: rect.top + ((1 - v.y) / 2) * size.height, visible: v.z < 1 }
      },
      lookAt: (eye: [number, number, number], target: [number, number, number]) => controls?.setLookAt?.(eye[0], eye[2], -eye[1], target[0], target[2], -target[1], false),
    }
  }, [camera, size, gl, model, controls])
  return null
}
