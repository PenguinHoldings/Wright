/**
 * Asset catalog — the furniture vocabulary the Resolver places (loaded from the backend).
 * Boxes stand in for GLBs in the 3D view; dimensions drive the placeholder geometry.
 */
export interface Asset {
  key: string
  name: string
  category: string
  profile_tags: string[]
  glb_url: string
  dimensions: { width: number; depth: number; height: number }
  description: string
  /** Per-asset corrective transforms applied at render — Sketchfab GLBs ship facing
   *  arbitrary axes, so we offset their natural orientation here once and reason about
   *  placement in scene coordinates everywhere else. `liftY` nudges the asset up off the
   *  floor (metres) to kill z-fighting on flat pieces like rugs. */
  transform?: { rotationY?: number; liftY?: number }
}

let CACHE: Asset[] = []

export async function loadAssets(): Promise<void> {
  try {
    const res = await fetch('/api/catalog/assets')
    if (!res.ok) {
      console.error(`[catalog] /api/catalog/assets returned ${res.status}`, await res.text())
      return
    }
    const data = await res.json()
    if (!Array.isArray(data)) {
      console.error('[catalog] expected array, got', data)
      return
    }
    CACHE = data
    console.info(`[catalog] loaded ${CACHE.length} assets`, CACHE.map((a) => a.key))
  } catch (err) {
    console.error('[catalog] fetch failed (backend down? proxy misconfigured?):', err)
  }
}

export const getAsset = (key: string): Asset | undefined => CACHE.find((a) => a.key === key)
export const allAssets = (): Asset[] => CACHE
