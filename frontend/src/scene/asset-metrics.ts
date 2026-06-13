/**
 * Measured asset footprints — the TRUE rendered size of each GLB, in scene metres.
 *
 * The catalog `dimensions` are hand-authored hints; the actual GLB is uniformly scaled to
 * its largest dimension at render, so its real footprint can differ. Collision needs the
 * real footprint or assets visually touch while the math thinks they're clear.
 *
 * Why a side cache and not ItemNode.dimensions: GLBMesh derives its scale factor from
 * item.dimensions (k = targetMax / currentMax). Writing the measured size back onto the
 * item would change that factor on the next render — a feedback loop. So the render layer
 * measures once and records HERE, keyed by asset key; collision reads from here and falls
 * back to catalog dimensions for assets not yet rendered this session.
 */
export interface Footprint3 { width: number; depth: number; height: number }

const measured = new Map<string, Footprint3>()

/** Record an asset's measured footprint (called by the render layer once per asset). */
export function setMeasuredFootprint(assetKey: string, fp: Footprint3): void {
  measured.set(assetKey, fp)
}

/** The measured footprint for an asset, or `undefined` if it hasn't rendered yet. */
export function getMeasuredFootprint(assetKey: string): Footprint3 | undefined {
  return measured.get(assetKey)
}
