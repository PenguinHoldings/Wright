/**
 * Demo seed — a pre-curated reference library. Composition is editorial: a central
 * cluster of spatial/mood references at hero scale, an object row below at smaller
 * scale, a material column to the right. All rotations are 0 — restraint, not
 * crafty-tilted polaroids.
 *
 * Every seed card ships a PRE-BAKED factual index (W2.6) so first-run retrieval works
 * with no API call and no key. Images live in /refs/sally/*; a missing file just shows
 * the placeholder without breaking the index.
 */
import { useBoard, type ReferenceCard, type ReferenceKind } from './board-store'
import type { RefIndex } from '../refs/types'

interface SeedSpec {
  filename: string
  x: number
  y: number
  width: number
  kind: ReferenceKind
  index: RefIndex
}

const SEED: SeedSpec[] = [
  {
    filename: 'loft_section_sketch.jpg', x: 80, y: 90, width: 240, kind: 'spatial',
    index: {
      caption: 'Architectural section sketch of a double-height loft interior',
      objects: ['staircase', 'mezzanine', 'tall window'],
      materials: ['concrete', 'steel'],
      colors: ['#d8d3c8', '#3a3a38'],
      room: null,
    },
  },
  {
    filename: 'wearstler_hotel_bel_air.jpg', x: 380, y: 60, width: 280, kind: 'source',
    index: {
      caption: 'Hotel lounge with sculptural plaster walls and warm brass accents',
      objects: ['lounge chair', 'console', 'pendant light'],
      materials: ['plaster', 'brass', 'travertine'],
      colors: ['#e6ddcd', '#b08d57', '#6d5b45'],
      room: 'living room',
    },
  },
  {
    filename: 'vanduysen_townhouse.jpg', x: 700, y: 120, width: 240, kind: 'source',
    index: {
      caption: 'Minimal Belgian townhouse interior in warm off-white lime plaster',
      objects: ['fireplace', 'low bench'],
      materials: ['lime plaster', 'pale oak', 'linen'],
      colors: ['#e9e4da', '#cbc2b2', '#8f8677'],
      room: 'living room',
    },
  },
  {
    filename: 'mood_late_afternoon_loft.jpg', x: 970, y: 80, width: 220, kind: 'mood',
    index: {
      caption: 'Late-afternoon sun raking across a loft floor through tall windows',
      objects: ['tall window', 'curtain'],
      materials: ['oak floor', 'plaster'],
      colors: ['#d9a86c', '#8a6a48', '#4c4033'],
      room: 'living room',
    },
  },
  {
    filename: 'sofa_leather_low_slung.jpg', x: 200, y: 510, width: 220, kind: 'object',
    index: {
      caption: 'Low-slung three-seat sofa in warm tan leather, mid-century silhouette',
      objects: ['sofa'],
      materials: ['tan leather', 'walnut'],
      colors: ['#a9713f', '#5c422c'],
      room: 'living room',
    },
  },
  {
    filename: 'chair_reading_holdovers.jpg', x: 460, y: 530, width: 190, kind: 'object',
    index: {
      caption: 'Wingback reading chair in rust corduroy beside a floor lamp',
      objects: ['armchair', 'floor lamp', 'side table'],
      materials: ['corduroy', 'dark wood'],
      colors: ['#9c5a33', '#3c332a'],
      room: 'living room',
    },
  },
  {
    filename: 'lamp_black_floor.jpg', x: 690, y: 510, width: 170, kind: 'object',
    index: {
      caption: 'Minimal black floor lamp with a slim linear stem',
      objects: ['floor lamp'],
      materials: ['blackened steel'],
      colors: ['#1c1c1c', '#e8e3d9'],
      room: null,
    },
  },
  {
    filename: 'table_oak_coffee.jpg', x: 900, y: 530, width: 210, kind: 'object',
    index: {
      caption: 'Solid oak coffee table with a tapered profile',
      objects: ['coffee table'],
      materials: ['oak'],
      colors: ['#b98d5e', '#7a5b3a'],
      room: 'living room',
    },
  },
  {
    filename: 'oak_floor_swatch.jpg', x: 1250, y: 80, width: 170, kind: 'material',
    index: {
      caption: 'Light oak plank flooring swatch with a matte finish',
      objects: [],
      materials: ['light oak', 'wood floor'],
      colors: ['#c8a878', '#a9895e'],
      room: null,
    },
  },
  {
    filename: 'plaster_warm_cream_close.jpg', x: 1270, y: 320, width: 170, kind: 'material',
    index: {
      caption: 'Close-up of warm cream plaster with a soft troweled texture',
      objects: [],
      materials: ['plaster'],
      colors: ['#e8ddc9', '#d4c6ac'],
      room: null,
    },
  },
  {
    filename: 'terracotta_swatch.jpg', x: 1250, y: 560, width: 170, kind: 'material',
    index: {
      caption: 'Warm terracotta plaster swatch',
      objects: [],
      materials: ['terracotta plaster'],
      colors: ['#b3603c', '#8f4a2e'],
      room: null,
    },
  },
  {
    filename: 'interior_belgian_townhouse.jpg', x: 110, y: 460, width: 220, kind: 'spatial',
    index: {
      caption: 'Belgian townhouse room with high ceilings and pale oak herringbone floor',
      objects: ['tall window', 'radiator'],
      materials: ['oak herringbone', 'plaster'],
      colors: ['#ddd5c6', '#b09a76'],
      room: 'living room',
    },
  },
]

export function seedSallysBoard() {
  const cards: ReferenceCard[] = SEED.map((s, i) => ({
    id: `seed_${i}`,
    src: `/refs/sally/${s.filename}`,
    source: 'seed',
    x: s.x,
    y: s.y,
    rotation: 0,
    width: s.width,
    kind: s.kind,
    note: s.index.caption,
    index: s.index,
    noteAnimatedAt: Date.now(), // suppress entrance animation for seed cards
    addedAt: Date.now(),
    z: i + 1,
  }))
  useBoard.getState().setAll(cards)
}
