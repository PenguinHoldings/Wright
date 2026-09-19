export interface WrightViewerQualityStore {
  setShading: (value: 'rendered') => void
  setTextures: (value: boolean) => void
  setEdges: (value: 'off') => void
  setShadows: (value: boolean) => void
  setSceneTheme: (value: string) => void
}

/**
 * Pascal viewer beta.5's optional TSL post-processing path can submit an invalid
 * WebGPU draw on Chrome. The base renderer remains fully functional, so Wright
 * keeps the effect layer off until the upstream pipeline is corrected.
 */
export const WRIGHT_DISABLE_PASCAL_POST_FX = true

/**
 * Pascal defaults its authoring editor to solid clay shading with illustrative edges. Wright's
 * homeowner workspace opens on the real authored GLB materials and physically based shading.
 * Advanced users can still change the display mode after this one-time project-load default.
 */
export function applyWrightViewerQuality(viewer: WrightViewerQualityStore): void {
  viewer.setShading('rendered')
  viewer.setTextures(true)
  viewer.setEdges('off')
  viewer.setShadows(true)
  viewer.setSceneTheme('studio')
}
