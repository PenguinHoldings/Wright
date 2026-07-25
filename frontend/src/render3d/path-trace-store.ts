/** Path-trace state shared between the canvas pass and UI chrome (see PathTracer.tsx). */
import { create } from 'zustand'
import { DEV } from '../dev'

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
  // Dev-flagged until the traced image is visually signed off on a real browser (the
  // embedded verification pane throttles rAF, which starves the refine loop) — flip the
  // default to true to make refine-on-rest the product behaviour.
  enabled: DEV,
  setEnabled: (enabled) => set({ enabled, tracing: false, samples: 0 }),
}))
