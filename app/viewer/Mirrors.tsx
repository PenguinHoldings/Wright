'use client'

/**
 * Real mirror reflections (docs/archive/REWORK.md §6): a planar reflector over the glass of each mirror in the
 * room in view. The environment alone makes a mirror read as a blue-grey board; a mirror that
 * shows the room is one of the strongest "this is real" cues. At most two per room, rendered
 * at reduced resolution, and only on devices with post FX.
 */
import type { SceneItem, SceneModel } from '@wright/engine'
import { useEffect, useMemo } from 'react'
import { reflector, vec3, vec4 } from 'three/tsl'
import { Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu'
import { headingToRotationY } from './to-pascal'

export const isMirror = (item: SceneItem) =>
  !item.asset && item.model?.recipe === 'wall_panel' && (item.slot === 'bath_mirror' || /mirror/i.test(item.name))

function Mirror({ item, scale }: { item: SceneItem; scale: number }) {
  const { width = 1.2, height = 0.9, frame = 0.03, depth = 0.04 } = item.model?.params ?? {}
  const mesh = useMemo(() => {
    const reflection = reflector({ resolutionScale: scale, bounces: false })
    const material = new MeshBasicNodeMaterial()
    // Silvered glass loses a little light and warms it slightly.
    material.colorNode = vec4(reflection.rgb.mul(vec3(0.9, 0.9, 0.88)), 1)
    const m = new Mesh(new PlaneGeometry(width - 2 * frame, height - 2 * frame), material)
    m.add(reflection.target)
    m.position.set(0, height / 2, depth / 2 + 0.006)
    return m
  }, [width, height, frame, depth, scale])
  useEffect(() => () => {
    mesh.geometry.dispose()
    ;(mesh.material as MeshBasicNodeMaterial).dispose()
  }, [mesh])
  return (
    <group position={[item.at[0], item.elevation, -item.at[1]]} rotation={[0, headingToRotationY(item.rot), 0]}>
      <primitive object={mesh} />
    </group>
  )
}

export default function Mirrors({ model, roomId, scale }: { model: SceneModel; roomId: string; scale: number }) {
  const mirrors = model.items.filter((i) => i.roomId === roomId && isMirror(i)).slice(0, 2)
  return <>{mirrors.map((m) => <Mirror key={m.id} item={m} scale={scale} />)}</>
}
