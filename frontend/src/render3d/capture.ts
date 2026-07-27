/**
 * Viewport capture — the frame the user is looking at, as a JPEG, for the render seam (W5).
 *
 * A module singleton rather than a store: the canvas registers exactly one capture function
 * on mount and nothing re-renders when it changes. It has to survive StrictMode's
 * double-mount, so re-registering simply overwrites (same lesson as PathTracer.tsx).
 *
 * The frame is read straight off the composited canvas, which is why SceneCanvas sets
 * `preserveDrawingBuffer: true`. Calling `gl.render()` ourselves would be cheaper but would
 * bypass the EffectComposer — we'd capture the scene without AO, bloom or tone-mapped
 * grading, i.e. not what the user sees, and it's exactly what they see that the image model
 * is being asked to keep.
 */

type CaptureFn = () => Promise<Blob | null>

let capture: CaptureFn | null = null

export function registerCapture(fn: CaptureFn) {
  capture = fn
}

export function clearCapture(fn: CaptureFn) {
  // Only the currently-registered fn may deregister — otherwise StrictMode's cleanup of the
  // first mount would tear down the second mount's live capture.
  if (capture === fn) capture = null
}

export function canCapture(): boolean {
  return capture !== null
}

/**
 * Where the camera is standing, in SCENE coordinates (x east, y north) — not world, so
 * callers can hand it straight to zone lookups without re-deriving the Z flip.
 *
 * Registered from inside the Canvas for the same reason the capture is: the camera lives in
 * r3f's state and there is otherwise no way to ask "which room am I looking at" from outside.
 */
type CameraProbe = () => [number, number]

let cameraProbe: CameraProbe | null = null

export function registerCameraProbe(fn: CameraProbe) {
  cameraProbe = fn
}

export function clearCameraProbe(fn: CameraProbe) {
  if (cameraProbe === fn) cameraProbe = null
}

/** The camera's scene-space position, or null when the canvas isn't mounted. */
export function cameraScenePos(): [number, number] | null {
  try {
    return cameraProbe ? cameraProbe() : null
  } catch {
    return null
  }
}

/** The composited frame as a JPEG blob, or null if the canvas isn't mounted / the read failed. */
export async function captureViewport(): Promise<Blob | null> {
  if (!capture) return null
  try {
    return await capture()
  } catch {
    return null
  }
}
