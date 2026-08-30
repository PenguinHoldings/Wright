/**
 * Does a piece RENDER facing the way the scene says it faces?
 *
 * Every layer above the viewport agrees on one convention: a rotation of 0 means facing north
 * (+y), and a heading is atan2(dx, dy). waypoints.ts, spatial-report.ts and relative-placement.ts
 * all use it. Nothing had ever checked that the VIEWPORT agrees — and a live run can score a
 * chair as perfectly facing a table in the scene IR while rendering it with its back turned,
 * which is exactly the complaint.
 *
 * So this bypasses opinion and applies the renderer's own transform, taken verbatim from
 * SceneCanvas' GLBMesh:
 *
 *     position={[x, ..., -y]}   rotation={[0, deg(item.rotation + rotationOffsetY), 0]}
 *
 * to the direction the meshes actually face. `scripts/measure-facing.mjs` measured that across
 * the catalogue: 22 of 23 seats face +Z in model space, so +Z is the forward vector to rotate.
 * The result is converted back to scene axes (world x = scene x, world z = -scene y) and
 * compared against what the scene layer means by that same angle.
 */
import { describe, it, expect } from 'vitest'
import { Object3D, Vector3 } from 'three'
import { yawToThree, threeToYaw } from './orientation'

const deg = (d: number) => (d * Math.PI) / 180

/** Where the mesh actually points, in SCENE axes, after the viewport's transform. */
function renderedFacing(rotationDeg: number, rotationOffsetY = 0): [number, number] {
  const o = new Object3D()
  o.rotation.set(0, yawToThree(rotationDeg, rotationOffsetY), 0)   // exactly what GLBMesh applies
  o.updateMatrixWorld(true)
  const fwd = new Vector3(0, 0, 1).applyQuaternion(o.quaternion)  // meshes face +Z
  return [fwd.x, -fwd.z]                                     // world -> scene: scene y = -world z
}

/** What every layer above the viewport means by that angle. */
const intendedFacing = (d: number): [number, number] => [Math.sin(deg(d)), Math.cos(deg(d))]

const dot = (a: [number, number], b: [number, number]) => a[0] * b[0] + a[1] * b[1]

describe('the viewport renders the heading the scene means', () => {
  for (const angle of [0, 45, 90, 135, 180, 225, 270, 315]) {
    it(`rotation ${angle}° points where the scene says it points`, () => {
      const rendered = renderedFacing(angle)
      const intended = intendedFacing(angle)
      const agreement = dot(rendered, intended)
      console.log(
        `${String(angle).padStart(3)}°  scene wants [${intended.map((n) => n.toFixed(2)).join(', ')}]` +
        `  renders as [${rendered.map((n) => n.toFixed(2)).join(', ')}]  agreement ${agreement.toFixed(2)}`,
      )
      expect(agreement).toBeGreaterThan(0.99)
    })
  }

  it('survives a per-asset offset, which corrects the mesh and not the heading', () => {
    // A mesh built 90 degrees out gets transform.rotationY = 90. Applying that offset must not
    // change WHERE the piece is deemed to point once the mesh is square.
    const off = renderedFacing(0, 90)
    const straight = renderedFacing(-90, 0)
    expect(off[0]).toBeCloseTo(straight[0], 6)
    expect(off[1]).toBeCloseTo(straight[1], 6)
  })

  it('round-trips a heading through the viewport and back', () => {
    for (const a of [0, 30, 90, 200, 359]) {
      expect(((threeToYaw(yawToThree(a)) % 360) + 360) % 360).toBeCloseTo(a % 360, 6)
    }
  })
})
