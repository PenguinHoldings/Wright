export interface Asset {
  key: string
  name: string
  category: 'sofa' | 'chair' | 'table' | 'lamp' | 'rug'
  profile_tags: string[]
  glb_url: string
  dimensions: { width: number; depth: number; height: number }
  description: string
}

let _catalog: Asset[] = []

export async function loadAssetCatalog(): Promise<Asset[]> {
  if (_catalog.length > 0) return _catalog
  const res = await fetch('/api/assets')
  _catalog = await res.json()
  return _catalog
}

export function getAsset(key: string): Asset | undefined {
  return _catalog.find((a) => a.key === key)
}

export function getAssetsByProfile(profileId: string): Asset[] {
  return _catalog.filter((a) => a.profile_tags.includes(profileId))
}

export function getAssetsByCategory(category: Asset['category']): Asset[] {
  return _catalog.filter((a) => a.category === category)
}
