/**
 * Fetch what a scene will need before the 3D is on screen: its real models (through the same queue
 * the stage uses, so they count as arrived when it mounts) and its texture maps (into the browser's
 * cache). Called from the step before the configurator, for the design the person is about to build.
 * Load this file with a dynamic import: it pulls the 3D code in with it.
 */
import type { SceneModel } from '@wright/engine'
import { prefetchAssets, warmDecoders } from './assets'
import { modelToPascal } from './to-pascal'

const fetched = new Set<string>()

export function warmScene(model: SceneModel): void {
  warmDecoders()
  prefetchAssets(model)
  const maps = modelToPascal(model, { overview: true }).library.flatMap((m) => Object.values((m as { preset?: { maps?: Record<string, string> } }).preset?.maps ?? {}))
  for (const url of new Set(maps)) {
    if (!url || fetched.has(url)) continue
    fetched.add(url)
    void fetch(url).then((r) => r.blob()).catch(() => { /* the material loads it itself */ })
  }
}
