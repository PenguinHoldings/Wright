/**
 * In-viewport path tracing (Phase 4, research/demo-overhaul-plan.md) — the settled render
 * direction (deterministic graphics, not diffusion) actually built.
 *
 * Interaction model: you orbit/walk in the ordinary raster pipeline; the moment the camera
 * RESTS, the frame progressively refines in place — grain resolving into global
 * illumination, soft window light, colour bleed — photoreal in a few seconds. Move again
 * and it's instant raster. The photoreal image is the scene IR, pixel for pixel: no
 * diffusion drift, which is the trust property the construction-verification story needs.
 *
 * Mechanics: `three-gpu-pathtracer`'s WebGLPathTracer shares the r3f WebGL context. While
 * tracing, a priority-1 useFrame takes over the frame loop (r3f auto-render off) and the
 * EffectComposer is disabled (SceneCanvas passes `enabled={!tracing}`); on movement both
 * flip back. Scene BVH rebuilds only when the scene version changes; camera-only changes
 * are a cheap updateCamera().
 *
 * Failure posture: if the scene graph defeats the tracer (exotic material, GPU limits),
 * path tracing disables itself for the session and the viewport silently stays raster.
 */
import { useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { WebGLPathTracer } from 'three-gpu-pathtracer'
import { useCameraRig } from './camera-rig'
import { usePathTrace, MAX_SAMPLES } from './path-trace-store'

/** How long the camera must be still before refinement starts (frames @ ~60fps). */
const STILL_FRAMES = 45

// Singleton stillness/build state (module scope on purpose — see note in PathTracer).
const _still = { v: 0 }
const _lastPose = { v: '' }
const _seenVersion = { v: -1 }

/** Fingerprint of everything that invalidates accumulated samples. */
function cameraPose(cam: THREE.Camera): string {
  const e = cam.matrixWorld.elements
  const fov = (cam as THREE.PerspectiveCamera).fov ?? 0
  return `${e[12].toFixed(3)},${e[13].toFixed(3)},${e[14].toFixed(3)},${e[0].toFixed(4)},${e[5].toFixed(4)},${e[10].toFixed(4)},${fov.toFixed(2)}`
}

/** Mounted only WHILE tracing: takes over the render loop and accumulates samples. */
function TraceLoop({ pt }: { pt: WebGLPathTracer }) {
  useFrame(() => {
    if (usePathTrace.getState().samples >= MAX_SAMPLES) return // hold the converged frame
    try {
      pt.renderSample()
      usePathTrace.setState({ samples: Math.floor(pt.samples) })
    } catch (err) {
      console.warn('[pathtracer] renderSample failed — disabled for this session:', err)
      usePathTrace.setState({ enabled: false, tracing: false })
    }
  }, 1)
  return null
}

export default function PathTracer({ sceneVersion }: { sceneVersion: number }) {
  const { gl, scene, camera } = useThree()
  const enabled = usePathTrace((s) => s.enabled)
  const tracing = usePathTrace((s) => s.tracing)

  const pt = useMemo(() => {
    const t = new WebGLPathTracer(gl)
    t.bounces = 4
    t.renderScale = 0.7
    t.tiles.set(2, 2)
    t.filterGlossyFactor = 0.5
    // MIS stays ON (the default): the studio HDRI is a dark room with small bright
    // softboxes — without env importance sampling, BRDF rays almost never find them and
    // the whole scene renders black with fireflies. (Verified: the official pathtracer
    // demo renders fine on this machine, so env CDF sampling works here.)
    // three's renderer settings (ACES, exposure) apply on the blit — keep look parity.
    return t
  }, [gl])
  // NO dispose-on-cleanup: StrictMode runs effect cleanups on the LIVE instance during its
  // mount→cleanup→remount cycle, so disposing here kills the tracer (and took the whole
  // frame subscription down with it). The tracer lives as long as the canvas — one instance
  // per WebGL context is the intended lifecycle.

  // NB: module-scope, not refs — StrictMode/dev double-mounts left two instances fighting
  // over per-instance refs (lastPose reset every frame → "moving" forever). Module state is
  // a singleton across remounts; the worst a duplicate does is double-count stillness.
  const still = _still
  const lastPose = _lastPose
  const seenVersion = _seenVersion

  useFrame(() => {
    if (!enabled) return

    // A scene edit invalidates the accumulated image immediately (checked in-loop so no
    // effect/setState-in-render dance).
    if (seenVersion.v !== sceneVersion) {
      seenVersion.v = sceneVersion
      still.v = 0
      if (usePathTrace.getState().tracing) usePathTrace.setState({ tracing: false, samples: 0 })
      return
    }

    const pose = cameraPose(camera)
    const moving = pose !== lastPose.v || useCameraRig.getState().dragging || useCameraRig.getState().animating
    lastPose.v = pose

    if (moving) {
      still.v = 0
      if (usePathTrace.getState().tracing) usePathTrace.setState({ tracing: false, samples: 0 })
      return
    }
    if (usePathTrace.getState().tracing) return

    still.v += 1
    if (still.v === STILL_FRAMES) {
      try {
        // Rebuild on every rest (not just per scene edit): textures/HDRI/GLBs stream in
        // AFTER first paint, and a build captured early bakes an unlit black scene into
        // the BVH materials forever. The rebuild is a one-frame hitch at rest — invisible
        // next to the multi-second refine that follows. (Optimize to updateCamera-once-
        // assets-settle if the hitch ever shows.)
        pt.setScene(scene, camera)
        usePathTrace.setState({ tracing: true, samples: 0 })
      } catch (err) {
        console.warn('[pathtracer] disabled for this session:', err)
        usePathTrace.setState({ enabled: false, tracing: false })
      }
    }
  })

  return tracing ? <TraceLoop pt={pt} /> : null
}

/** Overlay chip: quiet "developing" progress while the frame refines. Render OUTSIDE the
 *  canvas. Shows nothing in plain raster; a brass dot + sample count while tracing. */
export function PathTraceBadge() {
  const tracing = usePathTrace((s) => s.tracing)
  const samples = usePathTrace((s) => s.samples)
  if (!tracing) return null
  const done = samples >= MAX_SAMPLES
  return (
    <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-2 rounded-full border border-hairline bg-panel/90 px-3 py-1 shadow-sm backdrop-blur">
      <span className={`h-1.5 w-1.5 rounded-full ${done ? 'bg-emerald-500/80' : 'bg-brass animate-pulse'}`} />
      <span className="font-data text-[10.5px] text-ink-soft">
        {done ? 'render settled' : `rendering · ${Math.min(99, Math.round((samples / MAX_SAMPLES) * 100))}%`}
      </span>
    </div>
  )
}
