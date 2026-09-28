/**
 * Real product models can fail to load (a cold API, the upstream model host down). Pascal would
 * draw a red placeholder; instead we probe each model once and let the scene fall back to the
 * product's procedural recipe. The probe's GET warms the HTTP cache the model loader then hits.
 */
import type { SceneItem, SceneModel } from '@wright/engine'
import { assetUrl } from './to-pascal'

const status = new Map<string, Promise<boolean>>()
const key = (a: NonNullable<SceneItem['asset']>) => `${a.kind}:${a.id}`

/**
 * A sleeping free-tier API answers 429/5xx while it wakes (~30–60 s): retry with backoff before
 * giving up, so the first visitor after a quiet spell still gets the real models.
 */
async function fetchWithRetry(url: string, delays = [3000, 8000, 20000, 30000]): Promise<boolean> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url)
      if (r.ok) return true
      if (r.status === 404 || i >= delays.length) return false
    } catch {
      if (i >= delays.length) return false
    }
    await new Promise((res) => setTimeout(res, delays[i]))
  }
}

function probe(asset: NonNullable<SceneItem['asset']>): Promise<boolean> {
  const k = key(asset)
  let p = status.get(k)
  if (!p) {
    p = fetchWithRetry(assetUrl(asset))
    status.set(k, p)
  }
  return p
}

/** Keys of the model's assets that failed to load. */
export async function failedAssets(model: SceneModel): Promise<Set<string>> {
  const all = [...model.items, ...(model.decor ?? [])].filter((i) => i.asset).map((i) => i.asset!)
  const assets = [...new Map(all.map((a) => [key(a), a])).values()]
  const results = await Promise.all(assets.map(async (a) => [key(a), await probe(a)] as const))
  return new Set(results.filter(([, ok]) => !ok).map(([k]) => k))
}

/** The model with failed assets replaced by their procedural recipe. */
export function withoutFailed(model: SceneModel, failed: Set<string>): SceneModel {
  if (!failed.size) return model
  return {
    ...model,
    items: model.items.map((i) => (i.asset && failed.has(key(i.asset)) ? { ...i, asset: null } : i)),
    // A frame that fell back to its recipe brings its own bedding: drop the layer made for the frame.
    decor: (model.decor ?? [])
      .filter((d) => { const it = d.forItem ? model.items.find((i) => i.id === d.forItem) : null; return !(it?.asset && failed.has(key(it.asset))) })
      .map((d) => (d.asset && failed.has(key(d.asset)) ? { ...d, asset: undefined } : d)),
  }
}
