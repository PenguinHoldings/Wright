/**
 * ItemGizmo — direct manipulation of the selected furniture item, so the workspace feels like
 * 3D software and not just a chat box. Mounted once inside <Canvas>.
 *
 *   • Drag-move: press the item and drag; a ghost follows the cursor on the floor plane and,
 *     within 0.35 m of a wall, snaps flush facing the room (hold Alt to suppress). On release
 *     the move goes through the SAME mutation path as chat (move_object with an explicit pose)
 *     so collision, edit-memory and undo all engage. A colliding / out-of-room drop flashes red
 *     and the item stays put.
 *   • Rotate: drag the handle on the selection ring to spin about up — free, or Shift for 15°
 *     detents; dispatched as rotate_object on release.
 *   • Keyboard: arrows nudge (Shift = coarse), R rotates 15°, Delete removes, Esc cancels a drag.
 *
 * Every gesture is one undo step: begin()…commit() around the release; a burst of nudges collapses
 * into a single step via a short idle timer.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useScene } from '../scene/store'
import { useSelection } from '../scene/selection'
import { useCameraRig } from './camera-rig'
import { useUndoStack } from '../scene/undo-stack'
import { dispatch } from '../scene/mutators'
import { collides, zoneForPoint } from '../scene/collision'
import { getMeasuredFootprint } from '../scene/asset-metrics'
import { snapToWall, bearing, detent } from '../scene/gizmo-math'
import type { Vec2 } from '../scene/types'
import { yawToThree } from './orientation'

const ACCENT = '#B5966D'
const INVALID = '#C0532F'
const DRAG_THRESHOLD = 4 // px of movement before a press becomes a drag
const NUDGE = 0.05       // metres per arrow tap
const NUDGE_COARSE = 0.25
const ROTATE_STEP = 15   // degrees per R tap
const NUDGE_IDLE_MS = 600 // arrow taps within this window collapse into one undo step

type Footprint = { width: number; depth: number }
type DragState = {
  kind: 'move' | 'rotate'
  sx: number; sy: number; moved: boolean
  id: string; fp: Footprint
  rot: number            // live rotation (move keeps it; rotate updates it)
  pose: Vec2 | null      // live move target (rotate leaves the item where it is)
  invalid: boolean
  ox: number; oy: number // grab offset so the item doesn't jump to the cursor (move only)
  baseRot: number; startBearing: number // rotate only
}

function dispatchMove(id: string, position: Vec2, rotation: number) {
  dispatch([{ name: 'move_object', arguments: { item_id: id, at: { position, rotation } } }], undefined, 'user')
}

export default function ItemGizmo() {
  const selection = useSelection((s) => s.selection)
  const items = useScene((s) => s.scene.items)
  const walls = useScene((s) => s.scene.walls)
  const setDragging = useCameraRig((s) => s.setDragging)
  const { camera, gl } = useThree()

  const selId = selection?.kind === 'item' ? selection.id : null
  const item = selId ? items.find((it) => it.id === selId) ?? null : null

  const [preview, setPreview] = useState<{ position: Vec2; rotation: number } | null>(null)
  const [invalid, setInvalid] = useState(false)
  const [snapWallId, setSnapWallId] = useState<string | null>(null)
  const drag = useRef<DragState | null>(null)
  const nudgeTimer = useRef<number | null>(null)

  const tmp = useMemo(() => ({
    ray: new THREE.Raycaster(),
    plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    hit: new THREE.Vector3(),
    ndc: new THREE.Vector2(),
  }), [])

  // Client pixel → scene [x, y] via a raycast against the floor (y=0) plane.
  const groundAt = (clientX: number, clientY: number): Vec2 | null => {
    const rect = gl.domElement.getBoundingClientRect()
    tmp.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    tmp.ray.setFromCamera(tmp.ndc, camera)
    const hit = tmp.ray.ray.intersectPlane(tmp.plane, tmp.hit)
    return hit ? [hit.x, -hit.z] : null
  }

  const footprint: Footprint | null = item ? (getMeasuredFootprint(item.assetKey) ?? item.dimensions) : null

  const freezeCamera = () => {
    const c = useCameraRig.getState().controls
    if (c) c.enabled = false
    setDragging(true)
  }

  // ── Pointer drag (move + rotate) ──────────────────────────────────────────────
  useEffect(() => {
    if (!item) return
    const onMove = (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < DRAG_THRESHOLD) return
        d.moved = true
        useUndoStack.getState().begin()
      }
      const g = groundAt(e.clientX, e.clientY)
      if (!g) return
      const scene = useScene.getState().scene

      if (d.kind === 'rotate') {
        const raw = d.baseRot + (bearing(item.position, g) - d.startBearing)
        d.rot = e.shiftKey ? detent(raw, ROTATE_STEP) : ((raw % 360) + 360) % 360
        setPreview({ position: item.position, rotation: d.rot })
        return
      }

      // Move: cursor + grab offset, then snap flush to a nearby wall unless Alt is held.
      let pos: Vec2 = [g[0] + d.ox, g[1] + d.oy]
      let rot = d.rot
      let snappedWall: string | null = null
      if (!e.altKey) {
        const snap = snapToWall(pos, d.fp, scene.walls)
        if (snap) { pos = snap.position; rot = snap.rotation; snappedWall = snap.wallId }
      }
      const bad = collides(scene.items, pos, d.fp, rot, d.id) || !zoneForPoint(scene.zones, pos)
      d.pose = pos; d.rot = rot; d.invalid = bad
      setPreview({ position: pos, rotation: rot })
      setInvalid(bad)
      setSnapWallId(snappedWall)
    }
    const onUp = () => {
      const d = drag.current
      drag.current = null
      const c = useCameraRig.getState().controls
      if (c) c.enabled = true
      setSnapWallId(null)
      if (!d || !d.moved) { setDragging(false); setPreview(null); return }
      useCameraRig.getState().endDrag()

      if (d.kind === 'rotate') {
        dispatch([{ name: 'rotate_object', arguments: { item_id: d.id, degrees: d.rot - d.baseRot } }], undefined, 'user')
        useUndoStack.getState().commit()
        setPreview(null)
        return
      }
      if (d.pose && !d.invalid) {
        dispatchMove(d.id, d.pose, d.rot)
        useUndoStack.getState().commit()
        setPreview(null)
        setInvalid(false)
      } else {
        useUndoStack.getState().commit() // no change → discarded
        setInvalid(true)
        window.setTimeout(() => { setPreview(null); setInvalid(false) }, 200)
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id])

  // ── Keyboard ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!item) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      const cur = useScene.getState().scene.items.find((it) => it.id === item.id)
      if (!cur) return

      if (e.key === 'Escape' && drag.current?.moved) {
        drag.current = null
        const c = useCameraRig.getState().controls
        if (c) c.enabled = true
        setDragging(false)
        setPreview(null); setInvalid(false); setSnapWallId(null)
        useUndoStack.getState().commit() // no store change since begin() → discarded
        return
      }

      const nudges: Record<string, Vec2> = {
        ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1],
      }
      if (e.key in nudges) {
        e.preventDefault()
        const step = e.shiftKey ? NUDGE_COARSE : NUDGE
        const [dx, dy] = nudges[e.key]
        const pos: Vec2 = [cur.position[0] + dx * step, cur.position[1] + dy * step]
        const scene = useScene.getState().scene
        if (collides(scene.items, pos, footprint!, cur.rotation, cur.id) || !zoneForPoint(scene.zones, pos)) return
        if (nudgeTimer.current == null) useUndoStack.getState().begin()
        else window.clearTimeout(nudgeTimer.current)
        dispatchMove(cur.id, pos, cur.rotation)
        nudgeTimer.current = window.setTimeout(() => {
          useUndoStack.getState().commit()
          nudgeTimer.current = null
        }, NUDGE_IDLE_MS)
        return
      }
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault()
        useUndoStack.getState().begin()
        dispatch([{ name: 'rotate_object', arguments: { item_id: cur.id, degrees: ROTATE_STEP } }], undefined, 'user')
        useUndoStack.getState().commit()
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        useUndoStack.getState().begin()
        dispatch([{ name: 'delete_object', arguments: { item_id: cur.id } }], undefined, 'user')
        useUndoStack.getState().commit()
        useSelection.getState().clear()
        return
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id])

  if (!item || !footprint) return null

  const rad = yawToThree(item.rotation)   // grab volume must sit exactly on the rendered mesh
  const ringR = Math.max(footprint.width, footprint.depth) * 0.62
  const snapWall = snapWallId ? walls.find((w) => w.id === snapWallId) ?? null : null

  const onMoveDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    freezeCamera()
    const ne = e.nativeEvent
    const g = groundAt(ne.clientX, ne.clientY)
    drag.current = {
      kind: 'move', sx: ne.clientX, sy: ne.clientY, moved: false,
      id: item.id, fp: footprint, rot: item.rotation, pose: null, invalid: false,
      ox: g ? item.position[0] - g[0] : 0, oy: g ? item.position[1] - g[1] : 0,
      baseRot: item.rotation, startBearing: 0,
    }
  }
  const onRotateDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    freezeCamera()
    const ne = e.nativeEvent
    const g = groundAt(ne.clientX, ne.clientY)
    drag.current = {
      kind: 'rotate', sx: ne.clientX, sy: ne.clientY, moved: false,
      id: item.id, fp: footprint, rot: item.rotation, pose: null, invalid: false,
      ox: 0, oy: 0, baseRot: item.rotation, startBearing: g ? bearing(item.position, g) : 0,
    }
  }

  const pose = preview ?? { position: item.position, rotation: item.rotation }
  const prad = yawToThree(pose.rotation)
  const color = invalid ? INVALID : ACCENT

  return (
    <group>
      {/* Invisible grab volume over the selected item — receives the move pointer-down. */}
      <mesh
        position={[item.position[0], (item.elevation ?? 0) + item.dimensions.height / 2, -item.position[1]]}
        rotation={[0, rad, 0]}
        onPointerDown={onMoveDown}
      >
        <boxGeometry args={[footprint.width, item.dimensions.height, footprint.depth]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Rotate handle: a knob just outside the selection ring, spins with the item. */}
      <group position={[item.position[0], item.elevation ?? 0, -item.position[1]]} rotation={[0, prad, 0]}>
        <mesh position={[ringR + 0.14, 0.14, 0]} onPointerDown={onRotateDown}>
          <sphereGeometry args={[0.11, 16, 16]} />
          <meshBasicMaterial color={ACCENT} toneMapped={false} />
        </mesh>
        {/* little spoke connecting the ring to the knob */}
        <mesh position={[ringR * 0.5 + 0.07, 0.14, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.012, 0.012, ringR + 0.14, 8]} />
          <meshBasicMaterial color={ACCENT} transparent opacity={0.6} toneMapped={false} />
        </mesh>
      </group>

      {/* Wall highlight while snapping — a translucent accent skin on the target wall. */}
      {snapWall && (() => {
        const dx = snapWall.end[0] - snapWall.start[0], dy = snapWall.end[1] - snapWall.start[1]
        const len = Math.hypot(dx, dy) || 1
        return (
          <mesh
            position={[(snapWall.start[0] + snapWall.end[0]) / 2, snapWall.height / 2, -((snapWall.start[1] + snapWall.end[1]) / 2)]}
            rotation={[0, Math.atan2(dy, dx), 0]}
          >
            <boxGeometry args={[len, snapWall.height, 0.16]} />
            <meshBasicMaterial color={ACCENT} transparent opacity={0.14} depthWrite={false} />
          </mesh>
        )
      })()}

      {/* Ghost + ring at the drag target (or flashing red on an invalid drop). */}
      {preview && (
        <group position={[pose.position[0], 0, -pose.position[1]]} rotation={[0, prad, 0]}>
          <mesh position={[0, item.dimensions.height / 2, 0]}>
            <boxGeometry args={[footprint.width, item.dimensions.height, footprint.depth]} />
            <meshBasicMaterial color={color} transparent opacity={0.28} depthWrite={false} />
          </mesh>
          <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[ringR * 0.9, ringR, 48]} />
            <meshBasicMaterial color={color} transparent opacity={0.9} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
        </group>
      )}
    </group>
  )
}
