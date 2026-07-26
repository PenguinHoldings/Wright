/**
 * Floor-plan import.
 *
 * ============================ READ THIS BEFORE DEMOING ============================
 * The extractor is NOT implemented. `extractFloorPlan` recognises nothing about the
 * image it is handed: it plays back the timing of a real extraction and then returns the
 * prepared demo flat, whatever you drop on it.
 *
 * That is a deliberate, scoped stand-in for the demo, and it has one hard condition:
 * do not describe this as working on arbitrary plans. It imports one apartment. Saying
 * otherwise in a video, a pitch, or an investor conversation is a claim the code cannot
 * support, and the gap is trivially exposed by dropping a second plan.
 *
 * The real thing is a known, tractable piece of work — a vision model reads room names and
 * the printed dimensions off the plan (Egyptian developer plans label both, see
 * `Floor plans/HydePark_1.png`), a deterministic packer lays rooms out on a grid, and walls
 * and openings derive from the resulting rectangle boundaries. The standing rule holds:
 * semantics may come from a model, coordinates never do. `FloorPlanExtractor` is the seam
 * that work drops into, and `stagedExtractor` is what stands in until then.
 * ==================================================================================
 */
import type { Scene } from '../scene/types'
import { DEMO_SCENE } from '../scene/demo-template'

export interface ExtractionStep {
  /** Shown to the user while this step runs. */
  label: string
  /** How long this step takes, ms. */
  duration: number
}

/** The steps a real extraction goes through, in order. These are the same phases the real
 *  pipeline will report, so the UI does not change when the extractor becomes real. */
export const EXTRACTION_STEPS: ExtractionStep[] = [
  { label: 'Reading the plan', duration: 900 },
  { label: 'Detecting walls and openings', duration: 1400 },
  { label: 'Identifying rooms and dimensions', duration: 1200 },
  { label: 'Building the 3D model', duration: 1000 },
]

export const EXTRACTION_TOTAL_MS = EXTRACTION_STEPS.reduce((s, x) => s + x.duration, 0)

export interface ExtractionResult {
  scene: Scene
  /** Rooms found, for the confirm step. */
  rooms: { name: string; area: number }[]
  /** False whenever the geometry did not come from the image. Anything that surfaces this
   *  result to a user must not present it as a reading of their plan. */
  extracted: boolean
}

export type FloorPlanExtractor = (
  file: File,
  onStep: (index: number, label: string) => void,
) => Promise<ExtractionResult>

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

const shoelace = (poly: [number, number][]): number => {
  let a = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]
    const [x2, y2] = poly[(i + 1) % poly.length]
    a += x1 * y2 - x2 * y1
  }
  return Math.abs(a) / 2
}

/** The stand-in. Ignores `file` entirely beyond checking it is an image, walks the step
 *  timings, and returns the demo flat. */
export const stagedExtractor: FloorPlanExtractor = async (file, onStep) => {
  if (!file.type.startsWith('image/')) throw new Error('Floor plan must be an image')

  for (let i = 0; i < EXTRACTION_STEPS.length; i++) {
    onStep(i, EXTRACTION_STEPS[i].label)
    await wait(EXTRACTION_STEPS[i].duration)
  }

  const scene = structuredClone(DEMO_SCENE)
  return {
    scene,
    rooms: scene.zones.map((z) => ({ name: z.name, area: shoelace(z.polygon) })),
    extracted: false,
  }
}

/** Swap this for the real extractor when it exists; nothing else needs to change. */
export const extractFloorPlan: FloorPlanExtractor = stagedExtractor
