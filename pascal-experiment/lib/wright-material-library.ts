import {
  registerLibraryMaterials,
  toLibraryMaterialRef,
  type MaterialCatalogItem,
  type MaterialCategory,
  type MaterialSurface,
  type SceneGraph,
} from '@pascal-app/core'
import type { Material } from './wright-types'

interface TextureSet {
  matches: RegExp
  id: string
  label: string
  directory: string
  basename: string
  category: MaterialCategory
  surfaces: MaterialSurface[]
  tileMetres: number
  roughness: number
  tintable?: boolean
  displacement?: boolean
}

// These are the same licensed 2K PBR sets used by Wright's original viewport.
// Pascal's generated architecture uses world UVs (one UV unit = one metre), so
// repeat is the reciprocal of the photographed real-world tile size.
const TEXTURE_SETS: TextureSet[] = [
  { matches: /walnut|mahogany|dark wood/, id: 'dark-wood', label: 'Dark wood', directory: 'dark-wood', basename: 'dark_wood', category: 'wood', surfaces: ['floor', 'wall', 'furniture'], tileMetres: 2, roughness: 0.58, displacement: true },
  { matches: /parquet|herringbone/, id: 'herringbone', label: 'Herringbone parquet', directory: 'herringbone', basename: 'herringbone_parquet', category: 'wood', surfaces: ['floor'], tileMetres: 1.1, roughness: 0.55, displacement: true },
  { matches: /oak|ash|maple|birch|beech|pine|plank|wood|timber/, id: 'light-oak', label: 'Natural oak', directory: 'laminate', basename: 'laminate_floor_02', category: 'wood', surfaces: ['floor', 'wall', 'furniture'], tileMetres: 2, roughness: 0.58, displacement: true },
  { matches: /galala/, id: 'galala-limestone', label: 'Galala limestone', directory: 'marble', basename: 'marble_01', category: 'stone', surfaces: ['floor', 'wall', 'furniture'], tileMetres: 2, roughness: 0.48, displacement: true },
  { matches: /limestone|sandstone|stone/, id: 'limestone', label: 'Natural stone', directory: 'stone-tiles', basename: 'stone_tiles_02', category: 'stone', surfaces: ['floor', 'wall', 'outdoor'], tileMetres: 1.2, roughness: 0.62, displacement: true },
  { matches: /marble/, id: 'marble', label: 'Natural marble', directory: 'marble', basename: 'marble_01', category: 'stone', surfaces: ['floor', 'wall', 'furniture'], tileMetres: 1.4, roughness: 0.34, displacement: true },
  { matches: /granite/, id: 'granite', label: 'Granite tile', directory: 'granite', basename: 'granite_tile', category: 'stone', surfaces: ['floor', 'wall', 'outdoor'], tileMetres: 1.2, roughness: 0.5, displacement: true },
  { matches: /slate/, id: 'slate', label: 'Slate floor', directory: 'slate', basename: 'slate_floor', category: 'stone', surfaces: ['floor', 'outdoor'], tileMetres: 1.2, roughness: 0.68, displacement: true },
  { matches: /terrazzo/, id: 'terrazzo', label: 'Terrazzo tile', directory: 'terrazzo', basename: 'terrazzo_tiles', category: 'tile', surfaces: ['floor', 'wall'], tileMetres: 1.2, roughness: 0.54, displacement: true },
  { matches: /terracotta/, id: 'terracotta', label: 'Terracotta tile', directory: 'terracotta', basename: 'terracotta_floor_tiles', category: 'tile', surfaces: ['floor', 'wall', 'outdoor'], tileMetres: 1.1, roughness: 0.72, displacement: true },
  { matches: /ceramic|porcelain/, id: 'ceramic', label: 'Ceramic tile', directory: 'square-tiles', basename: 'square_tiles_02', category: 'tile', surfaces: ['floor', 'wall'], tileMetres: 1, roughness: 0.42, displacement: true },
  { matches: /tile/, id: 'floor-tile', label: 'Floor tile', directory: 'floor-tiles', basename: 'floor_tiles_06', category: 'tile', surfaces: ['floor', 'wall'], tileMetres: 1.2, roughness: 0.5, displacement: true },
  { matches: /concrete|cement/, id: 'concrete', label: 'Smooth concrete', directory: 'concrete', basename: 'smooth_concrete_floor', category: 'concrete', surfaces: ['floor', 'wall', 'outdoor'], tileMetres: 1.5, roughness: 0.7, displacement: true },
  { matches: /brick/, id: 'brick', label: 'Red brick', directory: 'brick', basename: 'red_brick_03', category: 'brick', surfaces: ['wall', 'outdoor'], tileMetres: 1.6, roughness: 0.82 },
  { matches: /clay|stucco/, id: 'clay-plaster', label: 'Textured clay plaster', directory: 'plastered-wall', basename: 'plastered_wall_03', category: 'other', surfaces: ['wall', 'ceiling'], tileMetres: 2.4, roughness: 0.88, tintable: true },
  { matches: /plaster|paint|gypsum|chalk|white|sage|blue|green|grey|gray|beige|cream|ivory|sand|greige/, id: 'painted-plaster', label: 'Painted plaster', directory: 'plaster', basename: 'painted_plaster_wall', category: 'colors', surfaces: ['wall', 'ceiling'], tileMetres: 2.4, roughness: 0.9, tintable: true },
]

function normalizedHex(value: string): string {
  const hex = value.toLowerCase().replace(/[^a-f0-9]/g, '')
  return hex.length === 3 || hex.length === 6 ? hex : 'ffffff'
}

function textureSet(material: Material): TextureSet | undefined {
  const name = material.name.toLowerCase()
  return TEXTURE_SETS.find((candidate) => candidate.matches.test(name))
}

export function wrightLibraryMaterialId(material: Material): string | null {
  const set = textureSet(material)
  if (!set) return null
  return `wright-${set.id}${set.tintable ? `-${normalizedHex(material.color)}` : ''}`
}

export function wrightLibraryMaterialRef(material: Material): string | null {
  const id = wrightLibraryMaterialId(material)
  return id ? toLibraryMaterialRef(id) : null
}

function currentOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_TEXTURE_BASE_URL ?? process.env.NEXT_PUBLIC_ASSET_BASE_URL
  if (configured) return configured
  return typeof window === 'undefined' ? 'http://127.0.0.1:5190' : window.location.origin
}

export function wrightMaterialCatalogItem(material: Material, origin = currentOrigin()): MaterialCatalogItem | null {
  const set = textureSet(material)
  const id = wrightLibraryMaterialId(material)
  if (!set || !id) return null
  const base = `${origin.replace(/\/$/, '')}/textures/${set.directory}/${set.basename}`
  const repeat = 1 / set.tileMetres
  const maps = {
    albedoMap: `${base}_diff_2k.jpg`,
    normalMap: `${base}_nor_gl_2k.jpg`,
    roughnessMap: `${base}_rough_2k.jpg`,
    aoMap: `${base}_ao_2k.jpg`,
    ...(set.displacement ? { displacementMap: `${base}_disp_2k.jpg` } : {}),
  }
  return {
    id,
    label: set.tintable ? material.name : set.label,
    category: set.category,
    source: 'workspace',
    surfaces: set.surfaces,
    description: `Wright licensed 2K ${set.label.toLowerCase()} finish`,
    previewThumbnailUrl: maps.albedoMap,
    previewColor: set.tintable ? material.color : undefined,
    preset: {
      maps,
      mapProperties: {
        color: set.tintable ? material.color : '#ffffff',
        roughness: set.roughness,
        metalness: 0,
        repeatX: repeat,
        repeatY: repeat,
        rotation: 0,
        wrapS: 'Repeat',
        wrapT: 'Repeat',
        normalScaleX: 1,
        normalScaleY: 1,
        emissiveIntensity: 1,
        // Keep geometry stable across CSG wall openings. Normal and AO maps provide
        // the depth cue; displacement remains available in the payload at zero scale.
        displacementScale: 0,
        transparent: false,
        flipY: false,
        bumpScale: 1,
        emissiveColor: '#000000',
        aoMapIntensity: 1,
        side: 0,
        opacity: 1,
        lightMapIntensity: 1,
      },
    },
  }
}

export function registerWrightMaterial(material: Material, origin = currentOrigin()): string | null {
  const item = wrightMaterialCatalogItem(material, origin)
  if (!item) return null
  registerLibraryMaterials([item])
  return toLibraryMaterialRef(item.id)
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function asMaterial(value: unknown): Material | null {
  const candidate = record(value)
  return typeof candidate.name === 'string' && typeof candidate.color === 'string'
    ? { name: candidate.name, color: candidate.color }
    : null
}

/** Restore runtime PBR definitions and upgrade older color-only Wright slots on project open. */
export function registerWrightGraphMaterials(graph: SceneGraph, origin = currentOrigin()): void {
  const finishes: Material[] = []
  for (const node of Object.values(graph.nodes)) {
    const wright = record(record(node.metadata).wright)
    for (const key of ['material', 'floorMaterial', 'ceiling']) {
      const finish = asMaterial(wright[key])
      if (finish) finishes.push(finish)
    }
    const finish = asMaterial(wright.material)
    const ref = finish ? wrightLibraryMaterialRef(finish) : null
    if (ref && node.type === 'wall') {
      const slots = record(node.slots)
      ;(node as unknown as { slots: Record<string, string> }).slots = { ...slots, interior: ref, exterior: ref } as Record<string, string>
    } else if (ref && (node.type === 'slab' || node.type === 'ceiling')) {
      const slots = record(node.slots)
      ;(node as unknown as { slots: Record<string, string> }).slots = { ...slots, surface: ref } as Record<string, string>
    }
  }
  const items = finishes.map((finish) => wrightMaterialCatalogItem(finish, origin)).filter((item): item is MaterialCatalogItem => item !== null)
  if (items.length) registerLibraryMaterials(items)
}

export function isWrightLibraryMaterial(material: Material): boolean {
  return wrightLibraryMaterialId(material) !== null
}
