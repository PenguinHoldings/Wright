import {
  SceneMaterial,
  toSceneMaterialRef,
  useScene,
  type SceneMaterialId,
} from '@pascal-app/core'
import type { Material } from './wright-types'
import { registerWrightMaterial, wrightLibraryMaterialRef } from './wright-material-library'

function safePart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'finish'
}

function presetFor(name: string): 'custom' | 'wood' | 'concrete' | 'plaster' | 'tile' | 'marble' {
  const value = name.toLowerCase()
  if (/oak|wood|timber|walnut|ash/.test(value)) return 'wood'
  if (/concrete|cement/.test(value)) return 'concrete'
  if (/plaster|lime|chalk|paint|white|sage|blue|clay/.test(value)) return 'plaster'
  if (/marble|limestone|stone|galala/.test(value)) return 'marble'
  if (/tile|terrazzo|terracotta|ceramic/.test(value)) return 'tile'
  return 'custom'
}

export function wrightSceneMaterial(material: Material) {
  const hex = material.color.toLowerCase().replace(/[^a-f0-9]/g, '') || 'neutral'
  const id = `mat_wright-${safePart(material.name)}-${hex}` as SceneMaterialId
  const preset = presetFor(material.name)
  return SceneMaterial.parse({
    id,
    name: material.name,
    material: {
      preset,
      properties: {
        color: material.color,
        roughness: preset === 'marble' ? 0.42 : preset === 'wood' ? 0.62 : 0.82,
        metalness: 0,
        opacity: 1,
        transparent: false,
        side: 'double',
      },
    },
  })
}

export function wrightMaterialRef(material: Material): string {
  return wrightLibraryMaterialRef(material) ?? toSceneMaterialRef(wrightSceneMaterial(material).id)
}

export function ensureWrightSceneMaterial(material: Material): string {
  const libraryRef = registerWrightMaterial(material)
  if (libraryRef) return libraryRef
  const sceneMaterial = wrightSceneMaterial(material)
  const sceneMaterialId = sceneMaterial.id as SceneMaterialId
  const store = useScene.getState()
  if (!store.materials[sceneMaterialId]) store.addSceneMaterial(sceneMaterial)
  return toSceneMaterialRef(sceneMaterialId)
}
