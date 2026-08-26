/**
 * CameraRig — drives the three camera from the useCameraRig store. Three responsibilities:
 *   • Orbit mode: standard OrbitControls (the dollhouse read).
 *   • Walk mode: desktop first-person — drag to look, WASD/arrows to move, scroll to dolly,
 *     clamped to the floorplate polygon (no furniture collision, pro-viewport style).
 *   • Transitions: a 700 ms cubic ease whenever the mode flips or a focus request lands, so the
 *     camera never jump-cuts. Controls are frozen mid-glide.
 *
 * Lives inside <Canvas>. Mount ONE per canvas, replacing the bare <OrbitControls>.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import { CameraControls } from '@react-three/drei'
import CameraControlsImpl from 'camera-controls'
import * as THREE from 'three'
import {
  useCameraRig, easeInOutCubic, lerpVec3, insideFloorplate, frameBox,
  EYE_HEIGHT, TRANSITION_MS, type Vec2, type Vec3,
} from './camera-rig'

interface Props {
  /** Default orbit pose (world space) — where Orbit returns to. */
  defaultPosition: Vec3
  defaultTarget: Vec3
  /** Floorplate zone polygons in SCENE space ([x, y], +Y north) for the walk clamp. */
  zonePolys: Vec2[][]
  /** Room centre in WORLD space, for framing Walk entry. */
  worldCenter: Vec3
}

type Pose = { position: Vec3; target: Vec3 }

const STEP_MS = 450 // glide time for a click-to-move step
const LOOK_SENS = 0.0032 // rad per pixel
const MAX_PITCH = (85 * Math.PI) / 180
// A narrow FOV suits the top-down dollhouse but feels claustrophobic on foot; walk mode opens up
// to a natural interior field of view. Lerped on mode change so it eases rather than pops.
const ORBIT_FOV = 42
const WALK_FOV = 72
// Camera-controls easing: snappy for live interaction, gentler for camera-follows-edit glides.
const BASE_SMOOTHTIME = 0.12
const EDIT_GLIDE_SMOOTHTIME = 0.55
const EDIT_GLIDE_MS = 1200 // walk-mode camera-follows-edit glide (slower than a mode flip)

export default function CameraRig({ defaultPosition, defaultTarget, zonePolys, worldCenter }: Props) {
  const { camera, gl, invalidate } = useThree()
  const mode = useCameraRig((s) => s.mode)
  const focus = useCameraRig((s) => s.focusRequest)
  const setAnimating = useCameraRig((s) => s.setAnimating)
  const setControls = useCameraRig((s) => s.setControls)
  const controls = useRef<CameraControlsImpl>(null)

  // Animation state (null when idle).
  const anim = useRef<{ t0: number; dur: number; from: Pose; to: Pose } | null>(null)
  // First-person look angles + input.
  const yaw = useRef(0)
  const pitch = useRef(0)
  const drag = useRef<{ x: number; y: number; sx: number; sy: number; moved: boolean } | null>(null)
  const lastMode = useRef(mode)
  const lastFocusId = useRef(0)
  const indicator = useRef<THREE.Mesh>(null)      // ground marker at the walk-to point
  const hover = useRef<{ x: number; y: number } | null>(null) // last cursor NDC over the canvas

  const tmp = useMemo(() => ({
    dir: new THREE.Vector3(),
    ray: new THREE.Raycaster(), plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    hit: new THREE.Vector3(), ndc: new THREE.Vector2(),
    frustum: new THREE.Frustum(), projView: new THREE.Matrix4(),
    sphere: new THREE.Sphere(), center: new THREE.Vector3(),
  }), [])

  // Soft focus (camera-follows-edit): already comfortably framed → don't yank the camera.
  // "Comfortable" = the target sphere is inside the frustum AND subtends ≥ ~15% of frame height.
  const wellFramed = (box: { min: Vec3; max: Vec3 }): boolean => {
    tmp.center.set((box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2)
    const radius = Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2], 0.5) * 0.5
    tmp.projView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    tmp.frustum.setFromProjectionMatrix(tmp.projView)
    tmp.sphere.set(tmp.center, radius)
    if (!tmp.frustum.intersectsSphere(tmp.sphere)) return false
    const dist = camera.position.distanceTo(tmp.center)
    const fov = (((camera as THREE.PerspectiveCamera).fov ?? 42) * Math.PI) / 180
    const frac = radius / Math.max(0.001, dist * Math.tan(fov / 2))
    return frac >= 0.15
  }

  const currentTarget = (): Vec3 => {
    camera.getWorldDirection(tmp.dir)
    return [camera.position.x + tmp.dir.x * 3, camera.position.y + tmp.dir.y * 3, camera.position.z + tmp.dir.z * 3]
  }

  // Manual glide (walk transitions only — orbit uses CameraControls' native setLookAt).
  const startAnim = (to: Pose, dur = TRANSITION_MS) => {
    anim.current = { t0: performance.now(), dur, from: { position: [camera.position.x, camera.position.y, camera.position.z], target: currentTarget() }, to }
    setAnimating(true)
  }

  // Glide the orbit camera to a pose via camera-controls, syncing it to the live camera first so
  // a transition out of walk mode starts from where you were standing (no snap).
  const orbitTo = (to: Pose, transition = true, slow = false) => {
    const c = controls.current
    if (!c) return
    const t = currentTarget()
    c.setLookAt(camera.position.x, camera.position.y, camera.position.z, t[0], t[1], t[2], false)
    // Camera-follows-edit glides ease in gently (slow) without making live dragging feel laggy —
    // bump smoothTime just for this transition, then restore once it comes to rest.
    if (slow && transition) {
      c.smoothTime = EDIT_GLIDE_SMOOTHTIME
      const restore = () => { c.smoothTime = BASE_SMOOTHTIME; c.removeEventListener('rest', restore as () => void) }
      c.addEventListener('rest', restore as () => void)
    }
    c.setLookAt(to.position[0], to.position[1], to.position[2], to.target[0], to.target[1], to.target[2], transition)
  }

  // Walk-entry pose: stand back from the room centre along the current view azimuth, at eye
  // height, looking at the centre — clamped inside the floorplate.
  const walkEnterPose = (): Pose => {
    const c = worldCenter
    let dx = camera.position.x - c[0]
    let dz = camera.position.z - c[2]
    const len = Math.hypot(dx, dz) || 1
    dx /= len; dz /= len
    let pos: Vec3 = [c[0], EYE_HEIGHT, c[2]]
    for (let d = 3; d >= 0; d -= 0.5) {
      const cand: Vec3 = [c[0] + dx * d, EYE_HEIGHT, c[2] + dz * d]
      if (insideFloorplate([cand[0], -cand[2]], zonePolys)) { pos = cand; break }
    }
    return { position: pos, target: [c[0], 1.4, c[2]] }
  }

  // Sync camera-controls to the default orbit pose once it mounts (avoids a look-at-origin snap).
  useEffect(() => {
    controls.current?.setLookAt(defaultPosition[0], defaultPosition[1], defaultPosition[2], defaultTarget[0], defaultTarget[1], defaultTarget[2], false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // FOV is set instantly on mode change (no per-frame easing — that kept the render loop awake
  // every frame). Orbit uses a narrow lens for the dollhouse; walk opens to an interior FOV.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const targetFov = mode === 'firstperson' ? WALK_FOV : ORBIT_FOV
    if (cam.fov !== targetFov) { cam.fov = targetFov; cam.updateProjectionMatrix() }
    invalidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  // In demand mode the render loop sleeps at rest, so camera-controls' damping AND its
  // programmatic setLookAt glides need frames pumped or they never paint (a one-shot invalidate
  // can't self-drive: no frame → no controls.update() → no next 'update' event). camera-controls
  // fires 'wake' when it starts needing updates (user drag, dolly, or a setLookAt transition)
  // and 'sleep' when it comes to rest — so drive a rAF invalidate loop between the two. At rest
  // the pump is off and the GPU sleeps; during any camera motion it paints every frame.
  useEffect(() => {
    const c = controls.current
    if (!c || mode !== 'orbit') return
    let raf = 0
    const pump = () => { invalidate(); raf = requestAnimationFrame(pump) }
    const wake = () => { if (!raf) pump() }
    const sleep = () => { if (raf) { cancelAnimationFrame(raf); raf = 0 } }
    c.addEventListener('wake', wake as () => void)
    c.addEventListener('sleep', sleep as () => void)
    // Belt-and-suspenders: single-shot events that should always force at least one paint.
    c.addEventListener('update', invalidate as () => void)
    c.addEventListener('transitionstart', wake as () => void)
    return () => {
      c.removeEventListener('wake', wake as () => void)
      c.removeEventListener('sleep', sleep as () => void)
      c.removeEventListener('update', invalidate as () => void)
      c.removeEventListener('transitionstart', wake as () => void)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [mode, invalidate])

  // Transition on mode flip: walk = manual glide; orbit = camera-controls glide.
  useEffect(() => {
    if (mode === lastMode.current) return
    lastMode.current = mode
    if (mode === 'firstperson') startAnim(walkEnterPose())
    else orbitTo({ position: defaultPosition, target: defaultTarget })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  // Transition on a focus request (named view, camera-follows-edit).
  useEffect(() => {
    if (!focus || focus.id === lastFocusId.current) return
    lastFocusId.current = focus.id
    let to: Pose
    if (focus.position && focus.target) to = { position: focus.position, target: focus.target }
    else if (focus.box) {
      if (focus.soft && wellFramed(focus.box)) return // already on-screen & large enough — leave it
      to = frameBox(focus.box, [camera.position.x, camera.position.y, camera.position.z])
    }
    else return
    const editGlide = !!focus.box // camera-follows-edit (soft) — ease in gently and slower
    if (useCameraRig.getState().mode === 'orbit') orbitTo(to, true, editGlide)
    else startAnim(to, focus.durationMs ?? (editGlide ? EDIT_GLIDE_MS : undefined))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])

  // Glide to a floor point keeping the current heading — the Street-View "step forward" move.
  const stepTo = (x: number, z: number) => {
    camera.getWorldDirection(tmp.dir)
    tmp.dir.y = 0
    tmp.dir.normalize()
    startAnim(
      { position: [x, EYE_HEIGHT, z], target: [x + tmp.dir.x * 3, EYE_HEIGHT, z + tmp.dir.z * 3] },
      STEP_MS,
    )
  }

  // Walk input: drag to look, click the floor to move there (Street-View style), scroll to dolly.
  useEffect(() => {
    const el = gl.domElement
    const pdown = (e: PointerEvent) => {
      if (useCameraRig.getState().mode !== 'firstperson' || e.button !== 0) return
      drag.current = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false }
      el.setPointerCapture(e.pointerId)
    }
    const pmove = (e: PointerEvent) => {
      // Track the cursor as NDC so the ground indicator can follow it (walk mode).
      const rect = el.getBoundingClientRect()
      hover.current = { x: ((e.clientX - rect.left) / rect.width) * 2 - 1, y: -((e.clientY - rect.top) / rect.height) * 2 + 1 }
      const d = drag.current
      if (!d) return
      yaw.current -= (e.clientX - d.x) * LOOK_SENS
      pitch.current = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch.current - (e.clientY - d.y) * LOOK_SENS))
      d.x = e.clientX
      d.y = e.clientY
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 5) d.moved = true
    }
    const pleave = () => { hover.current = null }
    const pup = (e: PointerEvent) => {
      const d = drag.current
      drag.current = null
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      // A click (not a drag) on the floor → glide there.
      if (!d || d.moved || useCameraRig.getState().mode !== 'firstperson') return
      const rect = el.getBoundingClientRect()
      tmp.ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
      tmp.ray.setFromCamera(tmp.ndc, camera)
      const hit = tmp.ray.ray.intersectPlane(tmp.plane, tmp.hit)
      if (hit && insideFloorplate([hit.x, -hit.z], zonePolys)) stepTo(hit.x, hit.z)
    }
    const wheel = (e: WheelEvent) => {
      if (useCameraRig.getState().mode !== 'firstperson') return
      e.preventDefault()
      camera.getWorldDirection(tmp.dir)
      const step = -Math.sign(e.deltaY) * 0.5
      const nx = camera.position.x + tmp.dir.x * step
      const nz = camera.position.z + tmp.dir.z * step
      if (insideFloorplate([nx, -nz], zonePolys)) { camera.position.x = nx; camera.position.z = nz }
    }
    el.addEventListener('pointerdown', pdown)
    el.addEventListener('pointermove', pmove)
    el.addEventListener('pointerup', pup)
    el.addEventListener('pointerleave', pleave)
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      el.removeEventListener('pointerdown', pdown)
      el.removeEventListener('pointermove', pmove)
      el.removeEventListener('pointerup', pup)
      el.removeEventListener('pointerleave', pleave)
      el.removeEventListener('wheel', wheel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // When walk mode begins (after any entry animation settles), seed yaw/pitch from the camera so
  // look-controls don't snap.
  const seedLook = () => {
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ')
    yaw.current = e.y
    pitch.current = e.x
  }

  // Per-frame work is WALK-ONLY now. Orbit does nothing here, so in demand mode the loop
  // genuinely sleeps at rest (orbit interaction/transitions repaint via the camera-controls
  // 'update' → invalidate wiring above). Walk mode runs frameloop="always" (see SceneCanvas),
  // so this drives look, the walk-entry/step glides, and the ground indicator continuously.
  useFrame(() => {
    if (mode !== 'firstperson') return

    // Walk-entry / step glide in progress → ease pose, ignore look input.
    if (anim.current) {
      const t = easeInOutCubic((performance.now() - anim.current.t0) / anim.current.dur)
      const p = lerpVec3(anim.current.from.position, anim.current.to.position, t)
      const g = lerpVec3(anim.current.from.target, anim.current.to.target, t)
      camera.position.set(p[0], p[1], p[2])
      camera.lookAt(g[0], g[1], g[2])
      if (t >= 1) {
        anim.current = null
        setAnimating(false)
        seedLook() // walk transitions end here; re-derive look angles from the settled camera
      }
      return
    }

    // Drag-look; position changes come from click-to-move glides / wheel dolly.
    camera.rotation.set(pitch.current, yaw.current, 0, 'YXZ')
    camera.position.y = EYE_HEIGHT
    // Ground indicator follows the cursor to preview where a click will walk to.
    if (indicator.current) {
      let show = false
      if (hover.current) {
        tmp.ndc.set(hover.current.x, hover.current.y)
        tmp.ray.setFromCamera(tmp.ndc, camera)
        const hit = tmp.ray.ray.intersectPlane(tmp.plane, tmp.hit)
        if (hit && insideFloorplate([hit.x, -hit.z], zonePolys)) {
          indicator.current.position.set(hit.x, 0.02, hit.z)
          show = true
        }
      }
      indicator.current.visible = show
    }
  })

  // Orbit mode → camera-controls with a 3ds Max / Autodesk feel: dolly-to-cursor, middle-mouse
  // pan (truck), left-drag orbit, smooth damping. Not mounted in walk mode.
  return mode === 'orbit' ? (
    <CameraControls
      ref={(c) => { controls.current = c; setControls(c) }}
      makeDefault
      dollyToCursor
      smoothTime={BASE_SMOOTHTIME}
      draggingSmoothTime={0.05}
      minDistance={0.2}
      maxDistance={Math.hypot(defaultPosition[0] - defaultTarget[0], defaultPosition[2] - defaultTarget[2]) * 25}
      minPolarAngle={0}
      maxPolarAngle={Math.PI / 2 - 0.05}
      mouseButtons-left={CameraControlsImpl.ACTION.ROTATE}
      mouseButtons-middle={CameraControlsImpl.ACTION.TRUCK}
      mouseButtons-right={CameraControlsImpl.ACTION.TRUCK}
      mouseButtons-wheel={CameraControlsImpl.ACTION.DOLLY}
    />
  ) : (
    // Street-View style ground marker showing where a click will walk to.
    <mesh ref={indicator} rotation-x={-Math.PI / 2} visible={false} renderOrder={999}>
      <ringGeometry args={[0.26, 0.4, 48]} />
      <meshBasicMaterial color="#B5966D" transparent opacity={0.9} depthTest={false} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
      <mesh>
        <circleGeometry args={[0.12, 24]} />
        <meshBasicMaterial color="#B5966D" transparent opacity={0.45} depthTest={false} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
    </mesh>
  )
}
