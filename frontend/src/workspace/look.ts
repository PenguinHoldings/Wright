/**
 * peek_room — point the camera at a room, screenshot it, put the camera back.
 *
 * It uses the REAL viewport, not an off-screen render. An earlier version drew the scene
 * through a second camera into a render target, and it came back with walls, floor and doors
 * but no furniture: that path bypasses however the loaded GLBs get composed, so it produced
 * convincing photographs of empty rooms. captureViewport() reads the composited canvas — the
 * frame the user is actually looking at — which is why the render pipeline already uses it.
 *
 * The camera pose is precomputed per room by dollhouseView (corner opposite the door) and does
 * not depend on the contents, so peeking twice around an edit shows only what changed.
 */
import { captureViewport, canCapture } from '../render3d/capture'
import { dollhouseView } from '../render3d/dollhouse'
import { useCameraRig } from '../render3d/camera-rig'
import { uploadRefImage } from '../refs/client'
import { useScene } from '../scene/store'
import { useSelection } from '../scene/selection'

export interface RoomLook {
  zoneName: string
  url: string
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Openings as points on the plan — the pose only needs the doors. */
function openingPoints(scene: ReturnType<typeof useScene.getState>['scene']) {
  return (scene.openings ?? []).flatMap((o) => {
    const w = scene.walls.find((x) => x.id === o.wallId)
    if (!w) return []
    return [{
      type: o.type,
      at: [
        w.start[0] + (w.end[0] - w.start[0]) * o.position,
        w.start[1] + (w.end[1] - w.start[1]) * o.position,
      ] as [number, number],
    }]
  })
}

/**
 * Returns the hosted image URL, or null when the canvas is not mounted or the upload fails —
 * the caller then tells the model plainly that the peek failed, rather than letting it assume
 * it saw an empty room.
 */
export async function lookAtRoom(zoneId: string, zoneName: string): Promise<RoomLook | null> {
  if (!canCapture()) return null
  const scene = useScene.getState().scene
  const zone = scene.zones.find((z) => z.id === zoneId)
  if (!zone) return null

  const view = dollhouseView(
    { name: zone.name, polygon: zone.polygon as [number, number][] },
    openingPoints(scene),
  )

  // A selection ring baked into the shot would come back as a glowing ellipse on the floor.
  useSelection.getState().clear()

  const rig = useCameraRig.getState()
  rig.setMode('orbit')
  rig.requestFocus({ position: view.position, target: view.target, durationMs: 0 })
  // One frame to move, a few more for anything that lazy-loads into view.
  await wait(700)

  const blob = await captureViewport()
  if (!blob) return null
  const url = await uploadRefImage(blob)
  return url ? { zoneName, url } : null
}
