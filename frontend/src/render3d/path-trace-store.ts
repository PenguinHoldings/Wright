/** Path-trace state shared between the canvas pass and UI chrome (see PathTracer.tsx). */
import { create } from 'zustand'

/** Stop refining after this many samples — converged for interior scenes at demo scale. */
export const MAX_SAMPLES = 220

interface PathTraceState {
  /** Live: the path tracer currently owns the frame. */
  tracing: boolean
  samples: number
  /** User/system switch. Flipped off permanently if the tracer throws. */
  enabled: boolean
  setEnabled: (v: boolean) => void
}

export const usePathTrace = create<PathTraceState>((set) => ({
  tracing: false,
  samples: 0,
  // OFF by default, including under ?dev.
  //
  // It used to default to DEV, which coupled it to a flag that exists for entirely unrelated
  // reasons — the asset picker and the replay bar both live behind ?dev. Curating a room
  // therefore switched on a renderer that has never had a visual signoff, and the symptoms
  // are severe: the tracer takes over the frame and returns black, every camera move resets
  // accumulation to 0, and every scene edit forces a megakernel shader recompile that stalls
  // the tab hard enough to look like a freeze.
  //
  // Turn it on deliberately (setEnabled) when someone is actually working on the tracer.
  // Flip this default only after a lit traced frame has been confirmed in a real browser.
  enabled: false,
  setEnabled: (enabled) => set({ enabled, tracing: false, samples: 0 }),
}))
