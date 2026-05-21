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
}

let CACHE: Asset[] = []

export async function loadAssets(): Promise<void> {
  const res = await fetch('/api/catalog/assets')
  if (res.ok) CACHE = await res.json()
}

export const getAsset = (key: string): Asset | undefined => CACHE.find((a) => a.key === key)
export const allAssets = (): Asset[] => CACHE
