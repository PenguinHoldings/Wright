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

/** Relief strength per set: paint only hints at its trowel marks; stone, wood and weave read. */
const NORMAL_SCALE: Record<string, number> = { plaster: 0.12, 'plastered-wall': 0.18, 'beige-wall': 0.2 }

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function mix(hex: string, amount: number): string {
  // Blend a colour toward white; amount = share of the colour kept.
  const n = parseInt(hex.slice(1), 16)
  const ch = (shift: number) => Math.round(255 - (255 - ((n >> shift) & 255)) * amount)
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`
}

/** Scanned stone sets shown exactly as photographed (scripts/marble.mjs). */
const PHOTO_TRUE = new Set(['veined-marble', 'dark-marble'])

/** Measurement only: build every material without its texture maps (Stage's `notex` knob). */
let plain = false
export function setPlainMaterials(on: boolean) { plain = on }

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
  /** A procedural piece's part (recipe slot) as a physically plausible material in its colour. */
  slotRef: (slot: SlotDef, hex: string, hint?: SlotHint) => string
  /** A self-lit photographic view for a backplate panel of this size (scripts/backplates.mjs). */
  backplateRef: (plate: number, width: number, height: number) => string
  /** A print for a framed wall panel's canvas (scripts/art.mjs), or null when the look has none. */
  artRef: (look: string, width: number, height: number) => string | null
}

export const ART_LOOKS = ['sand-linen', 'quiet-luxury', 'neo-classic', 'boho', 'tonal']

export const BACKPLATES = ['compound-garden', 'compound-pool']

export interface SlotDef { id: string; finish?: string }
/** What the piece is: a mirror, and the words it's named or specified by (`cream boucle`, `honed travertine`). */
export interface SlotHint { mirror?: boolean; material?: string }

/** `relief`: borrow only the texture's surface (loops, slubs) and take the colour whole — a
 *  patterned bouclé photo would print its pattern. `photo`: show the photographed colour, only
 *  steered toward the piece's — multiplying oak by tan darkens it to walnut. */
type SlotLook = { roughness: number; metalness?: number; opacity?: number; set?: string; tile?: number; normal?: number; glow?: number; relief?: boolean; photo?: boolean }

const FABRIC = new Set(['upholstery', 'cushions', 'fabric', 'headboard', 'linen', 'pillows', 'field', 'border'])
const METAL = new Set(['metal', 'cord', 'rod'])

/** What each kind of part is made of: fabric has weave, wood has grain, metal and mirrors reflect. */
function slotLook(slot: SlotDef, hint: SlotHint): SlotLook {
  const named = materialLook(slot, (hint.material ?? '').toLowerCase())
  if (named) return named
  if (slot.id === 'panel') return hint.mirror ? { roughness: 0.03, metalness: 1 } : { roughness: 0.85, set: 'fabric-weave', tile: 0.6, normal: 0.3 }
  if (slot.finish === 'metal' || METAL.has(slot.id)) return { roughness: 0.3, metalness: 1 }
  if (slot.id === 'shade') return { roughness: 0.9, set: 'fabric-weave', tile: 0.25, normal: 0.3, glow: 0.35 }
  if (FABRIC.has(slot.id)) return { roughness: slot.id === 'linen' || slot.id === 'pillows' ? 0.95 : 0.88, set: 'fabric-weave', tile: slot.id === 'field' || slot.id === 'border' ? 0.5 : 0.3, normal: 0.7 }
  if (slot.finish === 'wood' || slot.id === 'body' || slot.id === 'trunk') return { roughness: 0.52, set: 'wood-grain', tile: 1.2, normal: 0.35 }
  if (slot.id === 'glass') return { roughness: 0.08, metalness: 0.6 }
  // A television that is off: black and smooth, but not a mirror of the sky.
  if (slot.id === 'screen') return { roughness: 0.3 }
  if (slot.id === 'glazing') return { roughness: 0.02, opacity: 0.16 }
  if (slot.id === 'ceramic') return { roughness: 0.1 }
  if (slot.id === 'fronts') return { roughness: 0.38 }
  if (slot.id === 'top') return { roughness: 0.28 }
  if (slot.id === 'pot' || slot.id === 'vase') return { roughness: 0.32 }
  if (slot.id === 'base' || slot.id === 'plinth') return { roughness: 0.4, metalness: 0.3 }
  if (slot.id === 'leaves' || slot.id === 'leaves_light' || slot.id === 'fronds' || slot.id === 'stems') return { roughness: 0.55 }
  if (slot.id === 'soil') return { roughness: 1 }
  return { roughness: 0.8 }
}

/**
 * The material a piece is named for, on the parts it applies to: a bouclé sofa's upholstery has
 * bouclé's loops, a travertine table's top and base are stone, an oak table's body has oak grain.
 */
function materialLook(slot: SlotDef, words: string): SlotLook | null {
  if (!words || slot.finish === 'metal' || METAL.has(slot.id) || slot.id === 'glass' || slot.id === 'glazing') return null
  if (FABRIC.has(slot.id)) {
    // A hand-knotted rug shows its whole design across about 3 m.
    if ((slot.id === 'field' || slot.id === 'border') && /persian|oriental|kilim|tabriz|kashan|vintage|patterned|heriz|medallion|isfahan|traditional/.test(words)) return { roughness: 0.95, set: 'persian-rug', tile: 3, normal: 0.6, photo: true }
    if (/rattan|cane|wicker|woven|rush/.test(words)) return { roughness: 0.7, set: 'cane', tile: 0.12, normal: 1, photo: true }
    if (/jacquard|damask|brocade|patterned|printed|ikat/.test(words)) return { roughness: 0.85, set: 'jacquard', tile: 0.3, normal: 0.6, photo: true }
    if (/boucl/.test(words)) return { roughness: 0.95, set: 'boucle', tile: 0.22, normal: 1.2, relief: true }
    // The velvet and leather scans are dyed (red velour, tan hide): borrow only their surface.
    if (/velvet|velour/.test(words)) return { roughness: 0.62, set: 'velvet', tile: 0.4, normal: 0.6, relief: true }
    if (/leather/.test(words)) return { roughness: 0.5, set: 'leather', tile: 0.5, normal: 0.6, relief: true }
    if (/linen/.test(words)) return { roughness: 0.95, set: 'linen', tile: 0.35, normal: 0.8, relief: true }
    return null
  }
  if (/travertin|limestone/.test(words)) return { roughness: 0.6, set: 'travertine', tile: 1.6, normal: 0.8, photo: true }
  if (/walnut/.test(words) && ['top', 'body', 'base', 'fronts', 'legs', 'frame', 'plinth'].includes(slot.id)) return { roughness: 0.45, set: 'walnut', tile: 1, normal: 0.4, photo: true }
  if (/\boak\b/.test(words) &&['top', 'body', 'base', 'fronts', 'legs', 'frame', 'plinth'].includes(slot.id)) return { roughness: 0.55, set: 'oak', tile: 1, normal: 0.4, photo: true }
  return null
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
