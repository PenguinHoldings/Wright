/**
 * Camera rig — the shared state and math behind Orbit / Walk (first-person) modes and animated
 * view transitions. The store holds intent (mode + a focus request); the r3f `CameraRig`
 * component (CameraRig.tsx) reads it and drives the actual three camera each frame. Pure helpers
 * live here so they can be unit-tested without a canvas (see camera-rig.test.ts).
 *
 * Coordinate note: the store and helpers work in WORLD space (three's +X right, +Y up, +Z toward
 * viewer). The scene IR is in metres with +Y = north; the viewport maps world Z = -sceneY. Callers
 * that start from scene polygons convert with [x, y] → [x, -y] before handing coords here.
 */
import { create } from 'zustand'

export type CameraMode = 'orbit' | 'firstperson'
export type Vec3 = [number, number, number]
export type Vec2 = [number, number]

/** A request to move the camera. `id` is a monotonic nonce so re-issuing the same target still
 *  re-fires the animation. Either an explicit pose (position+target, e.g. a named view) or a box
 *  to frame (camera-follows-edit, W1.2). `soft` = only move if the box is off-screen/small. */
export interface FocusRequest {
  id: number
  position?: Vec3
  target?: Vec3
  box?: { min: Vec3; max: Vec3 }
  soft?: boolean
  /** Glide duration override (ms). Defaults to TRANSITION_MS; Street-View steps use a snappier value. */
  durationMs?: number
}

interface CameraRigState {
  mode: CameraMode
  focusRequest: FocusRequest | null
  animating: boolean
  /** True while a gizmo drag is in progress. */
  dragging: boolean
  /** performance.now() when the last drag ended — selection handlers ignore the click that
   *  fires on the same pointer-up so a drop doesn't re-select whatever is under the cursor. */
  dragEndAt: number
  /** The live orbit-controls instance (structural — only `.enabled` is needed). The gizmo
   *  flips this OFF synchronously on grab so camera-controls doesn't steal the pointerdown
   *  (a React `enabled` prop would update a frame too late and the orbit would already start). */
  controls: { enabled: boolean } | null
  setMode: (m: CameraMode) => void
  toggleMode: () => void
  requestFocus: (f: Omit<FocusRequest, 'id'>) => void
  clearFocus: () => void
  setAnimating: (a: boolean) => void
  setDragging: (d: boolean) => void
  endDrag: () => void
  setControls: (c: { enabled: boolean } | null) => void
}

let seq = 1

export const useCameraRig = create<CameraRigState>((set, get) => ({
  mode: 'orbit',
  focusRequest: null,
  animating: false,
  dragging: false,
  dragEndAt: 0,
  controls: null,
  setMode: (mode) => set({ mode }),
  toggleMode: () => set({ mode: get().mode === 'orbit' ? 'firstperson' : 'orbit' }),
  requestFocus: (f) => set({ focusRequest: { ...f, id: seq++ } }),
  clearFocus: () => set({ focusRequest: null }),
  setAnimating: (animating) => set({ animating }),
  setDragging: (dragging) => set({ dragging }),
  endDrag: () => set({ dragging: false, dragEndAt: performance.now() }),
  setControls: (controls) => set({ controls }),
}))

// ── camera-follows-edit (W1.2) ────────────────────────────────────────────────
export type FocusBox = { min: Vec3; max: Vec3 }
export const SOFT_FOCUS_DEBOUNCE_MS = 400

let softTimer: ReturnType<typeof setTimeout> | null = null
let softPending: FocusBox | null = null
let lastSoftAt = -Infinity

/** Issue a soft, camera-follows-edit focus. Leading edge fires immediately when idle; further
 *  requests inside SOFT_FOCUS_DEBOUNCE_MS collapse to the latest box and glide once at window end
 *  — so a compound directive (several tool calls) produces one glide, not three (W1.2). `soft`
 *  means the CameraRig only actually moves if the box is off-screen or subtends < ~15% of frame. */
export function requestEditFocus(box: FocusBox): void {
  const now = Date.now()
  if (!softTimer && now - lastSoftAt >= SOFT_FOCUS_DEBOUNCE_MS) {
    lastSoftAt = now
    useCameraRig.getState().requestFocus({ box, soft: true })
    return
  }
  softPending = box
  if (softTimer) clearTimeout(softTimer)
  const wait = Math.max(0, SOFT_FOCUS_DEBOUNCE_MS - (now - lastSoftAt))
  softTimer = setTimeout(() => {
    softTimer = null
    if (!softPending) return
    lastSoftAt = Date.now()
    useCameraRig.getState().requestFocus({ box: softPending, soft: true })
    softPending = null
  }, wait)
}

/** Test-only: clear the debounce state so each case starts idle. */
export function _resetEditFocus(): void {
  if (softTimer) clearTimeout(softTimer)
  softTimer = null
  softPending = null
  lastSoftAt = -Infinity
}

// ── pure helpers ────────────────────────────────────────────────────────────

export const TRANSITION_MS = 700
export const EYE_HEIGHT = 1.6

/** Cubic ease-in-out on t∈[0,1]. Used for every camera glide. */
export function easeInOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t))
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
}

/** Ray-cast point-in-polygon (scene-space Vec2). Polygon is an ordered ring. */
export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    const intersect = yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** Shortest distance from a scene-space point to a polygon's edges. */
export function distToPolygonEdge(p: Vec2, poly: Vec2[]): number {
  let min = Infinity
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j]
    const [bx, by] = poly[i]
    const dx = bx - ax, dy = by - ay
    const len2 = dx * dx + dy * dy || 1
    let t = ((p[0] - ax) * dx + (p[1] - ay) * dy) / len2
    t = Math.min(1, Math.max(0, t))
    const cx = ax + t * dx, cy = ay + t * dy
    min = Math.min(min, Math.hypot(p[0] - cx, p[1] - cy))
  }
  return min
}

/** Is a scene-space point inside the floorplate (any zone polygon), at least `inset` m from a
 *  wall edge? Used to clamp first-person walking so you don't poke through walls. */
export function insideFloorplate(p: Vec2, polys: Vec2[][], inset = 0.3): boolean {
  return polys.some((poly) => pointInPolygon(p, poly) && distToPolygonEdge(p, poly) >= inset)
}

/** Given a world-space AABB and the current camera position, produce a pose that frames the box:
 *  look at its centre, pull the camera back along the current view azimuth far enough to fit the
 *  box in `fovDeg`, with a gentle downward tilt. Deterministic — no three dependency. */
export function frameBox(
  box: { min: Vec3; max: Vec3 },
  camPos: Vec3,
  fovDeg = 42,
): { position: Vec3; target: Vec3 } {
  const center: Vec3 = [
    (box.min[0] + box.max[0]) / 2,
    (box.min[1] + box.max[1]) / 2,
    (box.min[2] + box.max[2]) / 2,
  ]
  const sx = box.max[0] - box.min[0]
  const sy = box.max[1] - box.min[1]
  const sz = box.max[2] - box.min[2]
  const radius = Math.max(sx, sy, sz, 0.5) * 0.5
  const fov = (fovDeg * Math.PI) / 180
  // Frame loosely: sit well back so the edit reads in context (room around it) rather than
  // filling the frame — a calmer, wider "here's what changed" shot, not a hard zoom-in.
  const dist = (radius / Math.sin(fov / 2)) * 2.3 + radius * 2.5

  // horizontal direction from target toward the current camera (keeps the viewing azimuth)
  let dirx = camPos[0] - center[0]
  let dirz = camPos[2] - center[2]
  const hlen = Math.hypot(dirx, dirz) || 1
  dirx /= hlen
  dirz /= hlen
  const position: Vec3 = [
    center[0] + dirx * dist,
    center[1] + dist * 0.45, // gentle downward tilt
    center[2] + dirz * dist,
  ]
  return { position, target: center }
}
