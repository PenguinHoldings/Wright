import { computeBom, type Bom } from './bom'
import { resolveDesign, type ResolvedDesign } from './resolve'
import { compileScene, type SceneModel } from './scene'
import { buildSpec, type Spec } from './spec'
import { Design } from './types'

export interface Compiled {
  resolved: ResolvedDesign
  scene: SceneModel
  bom: Bom
  spec: Spec
}

/** Design → everything the app renders: scene model, priced bill, written spec. */
export function compile(input: Design): Compiled {
  const design = Design.parse(input)
  const resolved = resolveDesign(design)
  const scene = compileScene(resolved)
  const bom = computeBom(resolved)
  const spec = buildSpec(resolved, bom)
  return { resolved, scene, bom, spec }
}
