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

import { ART_LOOKS, BACKPLATES, mix, NORMAL_SCALE, PHOTO_TRUE, slotLook, slug, TINTABLE, textureBase, type SlotDef, type SlotHint } from './looks'

export { ART_LOOKS, BACKPLATES, textureBase, type SlotDef, type SlotHint } from './looks'

/** Measurement only: build every material without its texture maps (Stage's `notex` knob). */
let plain = false
export function setPlainMaterials(on: boolean) { plain = on }

export interface MaterialBundle {
  /** Scene materials to put in the graph. */
  sceneMaterials: Record<SceneMaterialId, SceneMaterial>
  /** Library materials to register before the graph mounts. */
  library: MaterialCatalogItem[]
  refFor: (spec: MaterialSpec) => string
  /** A procedural piece's part (recipe slot) as a physically plausible material in its colour. */
  slotRef: (slot: SlotDef, hex: string, hint?: SlotHint) => string
  /** A self-lit photographic view for a backplate panel of this size (scripts/backplates.mjs). */
  backplateRef: (plate: number, width: number, height: number) => string
  /** A print for a framed wall panel's canvas (scripts/art.mjs), or null when the look has none. */
  artRef: (look: string, width: number, height: number) => string | null
}

export function materialBundle(): MaterialBundle {
  const sceneMaterials: Record<SceneMaterialId, SceneMaterial> = {}
  const library = new Map<string, MaterialCatalogItem>()
  const base = textureBase()

  const refFor = (spec: MaterialSpec): string => {
    const color = spec.color.toLowerCase()
    if (spec.texture && !plain) {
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
          previewThumbnailUrl: `${dir}/diff.webp`,
          previewColor: tint,
          preset: {
            // Paint-like finishes take their colour from the finish and only borrow surface
            // relief from the photo; multiplying a grey plaster photo would muddy the paint.
            maps: TINTABLE.has(spec.texture)
              ? { normalMap: `${dir}/nor.webp`, roughnessMap: `${dir}/rough.webp` }
              : { albedoMap: `${dir}/diff.webp`, normalMap: `${dir}/nor.webp`, roughnessMap: `${dir}/rough.webp` },
            mapProperties: {
              color: tint, roughness: spec.roughness, metalness: spec.metalness ?? 0,
              repeatX: repeat, repeatY: repeat, rotation: 0, wrapS: 'Repeat', wrapT: 'Repeat',
              normalScaleX: NORMAL_SCALE[spec.texture] ?? 0.7, normalScaleY: NORMAL_SCALE[spec.texture] ?? 0.7, emissiveIntensity: 1, displacementScale: 0,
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

  const slotRef = (slot: SlotDef, hex: string, hint: SlotHint = {}): string => {
    const look = slotLook(slot, hint)
    const color = look.photo ? mix(hex.toLowerCase(), 0.3) : hex.toLowerCase()
    const id = `wright-slot-${look.set ?? 'plain'}${look.relief ? '-relief' : ''}-${color.slice(1)}-${Math.round(look.roughness * 100)}-${Math.round((look.metalness ?? 0) * 100)}-${Math.round((look.tile ?? 1) * 100)}-${look.glow ? 'glow' : ''}${look.opacity ? 'clear' : ''}`
    if (!library.has(id)) {
      const dir = look.set && !plain ? `${base}/textures/${look.set}` : null
      const repeat = 1 / (look.tile ?? 1)
      const n = look.normal ?? 0.5
      library.set(id, {
        id, label: slot.id, category: 'other', source: 'workspace',
        surfaces: ['furniture'], description: `Wright ${slot.id}`, previewColor: color,
        previewThumbnailUrl: dir ? `${dir}/diff.webp` : undefined,
        preset: {
          maps: dir ? (look.relief ? { normalMap: `${dir}/nor.webp`, roughnessMap: `${dir}/rough.webp` } : { albedoMap: `${dir}/diff.webp`, normalMap: `${dir}/nor.webp` }) : {},
          mapProperties: {
            color, roughness: look.roughness, metalness: look.metalness ?? 0,
            repeatX: repeat, repeatY: repeat, rotation: 0, wrapS: 'Repeat', wrapT: 'Repeat',
            normalScaleX: n, normalScaleY: n, displacementScale: 0,
            // Lampshades glow faintly, as lit fabric does.
            emissiveColor: look.glow ? '#ffc98a' : '#000000', emissiveIntensity: look.glow ?? 1,
            // Shower glass is clear: see-through, both faces.
            transparent: !!look.opacity, flipY: false, bumpScale: 1, aoMapIntensity: 1, side: look.opacity ? 2 : 0, opacity: look.opacity ?? 1, lightMapIntensity: 1,
          },
        },
      } as unknown as MaterialCatalogItem)
    }
    return toLibraryMaterialRef(id)
  }

  const backplateRef = (plate: number, width: number, height: number): string => {
    const name = BACKPLATES[plate % BACKPLATES.length]!
    const id = `wright-backplate-${name}-${Math.round(width * 10)}x${Math.round(height * 10)}`
    if (!library.has(id)) {
      const url = `${base}/backplates/${name}.webp`
      library.set(id, {
        id, label: 'view', category: 'other', source: 'workspace', surfaces: ['furniture'],
        description: 'Wright view', previewThumbnailUrl: url, previewColor: '#bcd0e0',
        preset: {
          // Unlit: the photo is its own light, so it reads as daylight whatever the sun does.
          maps: { emissiveMap: url },
          mapProperties: {
            color: '#000000', roughness: 1, metalness: 0,
            repeatX: 1 / width, repeatY: 1 / height, rotation: 0, wrapS: 'Repeat', wrapT: 'Repeat',
            normalScaleX: 1, normalScaleY: 1, displacementScale: 0,
            emissiveColor: '#ffffff', emissiveIntensity: 1.15,
            transparent: false, flipY: true, bumpScale: 1, aoMapIntensity: 1, side: 0, opacity: 1, lightMapIntensity: 1,
          },
        },
      } as unknown as MaterialCatalogItem)
    }
    return toLibraryMaterialRef(id)
  }

  const artRef = (look: string, width: number, height: number): string | null => {
    if (!ART_LOOKS.includes(look)) return null
    const name = `${look}-${width >= height ? 'l' : 'p'}`
    const id = `wright-art-${name}-${Math.round(width * 100)}x${Math.round(height * 100)}`
    if (!library.has(id)) {
      const url = `${base}/art/${name}.webp`
      library.set(id, {
        id, label: 'art', category: 'other', source: 'workspace', surfaces: ['furniture'],
        description: 'Wright wall art', previewThumbnailUrl: url, previewColor: '#e7e0d4',
        preset: {
          maps: { albedoMap: url },
          mapProperties: {
            color: '#ffffff', roughness: 0.8, metalness: 0,
            // The panel's UVs are centred and the print is rolled by half: one print per canvas.
            repeatX: 1 / width, repeatY: 1 / height, rotation: 0, wrapS: 'Repeat', wrapT: 'Repeat',
            normalScaleX: 1, normalScaleY: 1, displacementScale: 0, emissiveColor: '#000000', emissiveIntensity: 1,
            transparent: false, flipY: true, bumpScale: 1, aoMapIntensity: 1, side: 0, opacity: 1, lightMapIntensity: 1,
          },
        },
      } as unknown as MaterialCatalogItem)
    }
    return toLibraryMaterialRef(id)
  }

  return {
    sceneMaterials,
    get library() { return [...library.values()] },
    refFor,
    slotRef,
    backplateRef,
    artRef,
  }
}

export function registerLibrary(items: MaterialCatalogItem[]): void {
  if (items.length) registerLibraryMaterials(items)
}
