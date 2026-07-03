/**
 * ItemGizmo — direct manipulation of the selected furniture item, so the workspace feels like
 * 3D software and not just a chat box. Mounted once inside <Canvas>.
 *
 *   • Drag-move: press the selected item and drag; a ghost follows the cursor on the floor
 *     plane, the camera is frozen, and on release the move goes through the SAME mutation path
 *     as chat (move_object with an explicit position) so collision, edit-memory and undo all
 *     engage. A colliding / out-of-room drop flashes red and the item stays put.
 *   • Keyboard: arrows nudge (Shift = coarse), R rotates 15°, Delete removes, Esc cancels a drag.
 *
 * Every gesture is one undo step: a drag is begin()…commit() around the release; a burst of
 * nudges collapses into a single step via a short idle timer.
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
import type { Vec2 } from '../scene/types'

const ACCENT = '#B5966D'
const INVALID = '#C0532F'
const DRAG_THRESHOLD = 4 // px of movement before a press becomes a drag
const NUDGE = 0.05       // metres per arrow tap
const NUDGE_COARSE = 0.25
const ROTATE_STEP = 15   // degrees per R tap
const NUDGE_IDLE_MS = 600 // arrow taps within this window collapse into one undo step

type DragState = {
  sx: number; sy: number; moved: boolean
  rot: number; ox: number; oy: number
  id: string; fp: { width: number; depth: number }
  pose: Vec2 | null; invalid: boolean
}

/** Move the selected item to an explicit pose via the shared mutation path (collision, edit-
 *  memory, waypoints all engage). Callers wrap this in an undo group. */
function dispatchMove(id: string, position: Vec2, rotation: number) {
  dispatch([{ name: 'move_object', arguments: { item_id: id, at: { position, rotation } } }])
}

export default function ItemGizmo() {
  const selection = useSelection((s) => s.selection)
  const items = useScene((s) => s.scene.items)
  const setDragging = useCameraRig((s) => s.setDragging)
  const { camera, gl } = useThree()

  const selId = selection?.kind === 'item' ? selection.id : null
  const item = selId ? items.find((it) => it.id === selId) ?? null : null

  const [preview, setPreview] = useState<{ position: Vec2; rotation: number } | null>(null)
  const [invalid, setInvalid] = useState(false)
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

  const footprint = item ? (getMeasuredFootprint(item.assetKey) ?? item.dimensions) : null

  // ── Drag (pointer) ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!item) return
    const onMove = (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < DRAG_THRESHOLD) return
        d.moved = true
        setDragging(true)
        useUndoStack.getState().begin()
      }
      const g = groundAt(e.clientX, e.clientY)
      if (!g) return
      const pos: Vec2 = [g[0] + d.ox, g[1] + d.oy]
      const scene = useScene.getState().scene
      const bad = collides(scene.items, pos, d.fp, d.rot, d.id) || !zoneForPoint(scene.zones, pos)
      d.pose = pos; d.invalid = bad
      setPreview({ position: pos, rotation: d.rot })
      setInvalid(bad)
    }
    const onUp = () => {
      const d = drag.current
      drag.current = null
      // Always hand control back to the camera, even for a press that never became a drag.
      const c = useCameraRig.getState().controls
      if (c) c.enabled = true
      if (!d || !d.moved) { setDragging(false); setPreview(null); return }
      // Real drag: stamp the end so the click firing on this same pointer-up can't re-select
      // whatever is under the cursor (the floor/wall behind the drop).
      useCameraRig.getState().endDrag()
      if (d.pose && !d.invalid) {
        dispatchMove(d.id, d.pose, d.rot)
        useUndoStack.getState().commit()
        setPreview(null)
        setInvalid(false)
      } else {
        // Colliding / out-of-room: keep the snapshot as a no-op (discarded on commit), flash the
        // ring red at the item's home, and leave the item where it was.
        useUndoStack.getState().commit()
        setPreview({ position: [d.pose?.[0] ?? 0, d.pose?.[1] ?? 0], rotation: d.rot })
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

      // Esc cancels an in-progress drag.
      if (e.key === 'Escape' && drag.current?.moved) {
        drag.current = null
        setDragging(false)
        setPreview(null)
        setInvalid(false)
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
        // Collapse a burst of taps into one undo step: begin on the first, commit after idle.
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
        dispatch([{ name: 'rotate_object', arguments: { item_id: cur.id, degrees: ROTATE_STEP } }])
        useUndoStack.getState().commit()
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        useUndoStack.getState().begin()
        dispatch([{ name: 'delete_object', arguments: { item_id: cur.id } }])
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

  const rad = (item.rotation * Math.PI) / 180
  const ringR = Math.max(footprint.width, footprint.depth) * 0.62
  const onHandleDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    // Freeze the camera synchronously so camera-controls (which shares this pointerdown) can't
    // start an orbit — its own handler runs after r3f's and will see enabled=false.
    const c = useCameraRig.getState().controls
    if (c) c.enabled = false
    setDragging(true)
    const ne = e.nativeEvent
    const g = groundAt(ne.clientX, ne.clientY)
    drag.current = {
      sx: ne.clientX, sy: ne.clientY, moved: false,
      rot: item.rotation,
      ox: g ? item.position[0] - g[0] : 0,
      oy: g ? item.position[1] - g[1] : 0,
      id: item.id, fp: footprint, pose: null, invalid: false,
    }
  }

  const pose = preview ?? { position: item.position, rotation: item.rotation }
  const prad = (pose.rotation * Math.PI) / 180
  const color = invalid ? INVALID : ACCENT

  return (
    <group>
      {/* Invisible grab volume over the selected item — receives the drag pointer-down. */}
      <mesh
        position={[item.position[0], item.dimensions.height / 2, -item.position[1]]}
        rotation={[0, rad, 0]}
        onPointerDown={onHandleDown}
      >
        <boxGeometry args={[footprint.width, item.dimensions.height, footprint.depth]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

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
