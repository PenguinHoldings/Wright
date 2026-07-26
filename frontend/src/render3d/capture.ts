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

/** The composited frame as a JPEG blob, or null if the canvas isn't mounted / the read failed. */
export async function captureViewport(): Promise<Blob | null> {
  if (!capture) return null
  try {
    return await capture()
  } catch {
    return null
  }
}
