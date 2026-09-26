/**
 * Finish materials → Pascal material refs.
 *
 * Textured finishes become Pascal *library* materials backed by the 1K PBR sets in
 * /public/textures (Poly Haven, CC0); untextured ones become scene materials. Refs are stable
 * per (texture, colour, roughness), so identical finishes share one GPU material.
 */
import {
  registerLibraryMaterials,
  SceneMaterial,
  toLibraryMaterialRef,
  toSceneMaterialRef,
  type MaterialCatalogItem,
  type SceneMaterialId,
} from '@pascal-app/core'
import type { MaterialSpec } from '@wright/engine'

/** Paint-like sets take the finish colour fully; photographed materials are only steered toward it. */
const TINTABLE = new Set(['plaster', 'plastered-wall', 'beige-wall'])

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function mix(hex: string, amount: number): string {
  // Blend a colour toward white; amount = share of the colour kept.
  const n = parseInt(hex.slice(1), 16)
  const ch = (shift: number) => Math.round(255 - (255 - ((n >> shift) & 255)) * amount)
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`
}

/** Scanned stone sets shown exactly as photographed (scripts/marble.mjs). */
const PHOTO_TRUE = new Set(['veined-marble', 'dark-marble'])

export function textureBase(): string {
  const configured = process.env.NEXT_PUBLIC_TEXTURE_BASE_URL
  if (configured) return configured.replace(/\/$/, '')
  return typeof window === 'undefined' ? '' : window.location.origin
}

export interface MaterialBundle {
  /** Scene materials to put in the graph. */
  sceneMaterials: Record<SceneMaterialId, SceneMaterial>
  /** Library materials to register before the graph mounts. */
  library: MaterialCatalogItem[]
  refFor: (spec: MaterialSpec) => string
}

export function materialBundle(): MaterialBundle {
  const sceneMaterials: Record<SceneMaterialId, SceneMaterial> = {}
  const library = new Map<string, MaterialCatalogItem>()
  const base = textureBase()

  const refFor = (spec: MaterialSpec): string => {
    const color = spec.color.toLowerCase()
    if (spec.texture) {
      // Photographed stone is its own colour: tinting a scan of Carrara just greys it.
      const tint = TINTABLE.has(spec.texture) ? color : PHOTO_TRUE.has(spec.texture) ? '#ffffff' : mix(color, 0.45)
      const id = `wright-${spec.texture}-${tint.slice(1)}-${Math.round(spec.roughness * 100)}-${Math.round((spec.tile ?? 1.2) * 100)}`
      if (!library.has(id)) {
        const repeat = 1 / (spec.tile ?? 1.2)
        const dir = `${base}/textures/${spec.texture}`
        library.set(id, {
          id,
          label: spec.texture,
          category: 'other',
          source: 'workspace',
          surfaces: ['floor', 'wall', 'ceiling', 'furniture'],
          description: `Wright ${spec.texture}`,
          previewThumbnailUrl: `${dir}/diff.jpg`,
          previewColor: tint,
          preset: {
            // Paint-like finishes take their colour from the finish and only borrow surface
            // relief from the photo; multiplying a grey plaster photo would muddy the paint.
            maps: TINTABLE.has(spec.texture)
              ? { normalMap: `${dir}/nor.jpg`, roughnessMap: `${dir}/rough.jpg` }
              : { albedoMap: `${dir}/diff.jpg`, normalMap: `${dir}/nor.jpg`, roughnessMap: `${dir}/rough.jpg` },
            mapProperties: {
              color: tint, roughness: spec.roughness, metalness: spec.metalness ?? 0,
              repeatX: repeat, repeatY: repeat, rotation: 0, wrapS: 'Repeat', wrapT: 'Repeat',
              normalScaleX: 0.8, normalScaleY: 0.8, emissiveIntensity: 1, displacementScale: 0,
              transparent: false, flipY: false, bumpScale: 1, emissiveColor: '#000000', aoMapIntensity: 1,
              side: 0, opacity: 1, lightMapIntensity: 1,
            },
          },
        } as unknown as MaterialCatalogItem)
      }
      return toLibraryMaterialRef(id)
    }
    const id = `mat_wright-${slug(color)}-${Math.round(spec.roughness * 100)}-${Math.round((spec.metalness ?? 0) * 100)}` as SceneMaterialId
    if (!sceneMaterials[id]) {
      sceneMaterials[id] = SceneMaterial.parse({
        id,
        name: `Wright ${color}`,
        material: {
          preset: 'custom',
          properties: {
            color, roughness: spec.roughness, metalness: spec.metalness ?? 0,
            opacity: 1, transparent: false, side: 'double',
          },
        },
      })
    }
    return toSceneMaterialRef(id)
  }

  return {
    sceneMaterials,
    get library() { return [...library.values()] },
    refFor,
  }
}

export function registerLibrary(items: MaterialCatalogItem[]): void {
  if (items.length) registerLibraryMaterials(items)
}
