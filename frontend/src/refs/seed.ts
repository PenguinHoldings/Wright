/**
 * Demo seed — a pre-curated reference library for the first run. Every seed card ships a
 * PRE-BAKED factual index (W2.6) so first-run retrieval works with no API call and no
 * key. Images live in /refs/sally/*; a missing file just shows an empty tile without
 * breaking the index.
 */
import { useLibrary, type ReferenceCard, type ReferenceKind } from './library'
import type { RefIndex } from './types'

interface SeedSpec {
  filename: string
  kind: ReferenceKind
  index: RefIndex
}

const SEED: SeedSpec[] = [
  {
    filename: 'loft_section_sketch.jpg', kind: 'spatial',
    index: {
      caption: 'Architectural section sketch of a double-height loft interior',
      objects: ['staircase', 'mezzanine', 'tall window'],
      materials: ['concrete', 'steel'],
      colors: ['#d8d3c8', '#3a3a38'],
      room: null,
    },
  },
  {
    filename: 'wearstler_hotel_bel_air.jpg', kind: 'source',
    index: {
      caption: 'Hotel lounge with sculptural plaster walls and warm brass accents',
      objects: ['lounge chair', 'console', 'pendant light'],
      materials: ['plaster', 'brass', 'travertine'],
      colors: ['#e6ddcd', '#b08d57', '#6d5b45'],
      room: 'living room',
    },
  },
  {
    filename: 'vanduysen_townhouse.jpg', kind: 'source',
    index: {
      caption: 'Minimal Belgian townhouse interior in warm off-white lime plaster',
      objects: ['fireplace', 'low bench'],
      materials: ['lime plaster', 'pale oak', 'linen'],
      colors: ['#e9e4da', '#cbc2b2', '#8f8677'],
      room: 'living room',
    },
  },
  {
    filename: 'mood_late_afternoon_loft.jpg', kind: 'mood',
    index: {
      caption: 'Late-afternoon sun raking across a loft floor through tall windows',
      objects: ['tall window', 'curtain'],
      materials: ['oak floor', 'plaster'],
      colors: ['#d9a86c', '#8a6a48', '#4c4033'],
      room: 'living room',
    },
  },
  {
    filename: 'sofa_leather_low_slung.jpg', kind: 'object',
    index: {
      caption: 'Low-slung three-seat sofa in warm tan leather, mid-century silhouette',
      objects: ['sofa'],
      materials: ['tan leather', 'walnut'],
      colors: ['#a9713f', '#5c422c'],
      room: 'living room',
    },
  },
  {
    filename: 'chair_reading_holdovers.jpg', kind: 'object',
    index: {
      caption: 'Wingback reading chair in rust corduroy beside a floor lamp',
      objects: ['armchair', 'floor lamp', 'side table'],
      materials: ['corduroy', 'dark wood'],
      colors: ['#9c5a33', '#3c332a'],
      room: 'living room',
    },
  },
  {
    filename: 'lamp_black_floor.jpg', kind: 'object',
    index: {
      caption: 'Minimal black floor lamp with a slim linear stem',
      objects: ['floor lamp'],
      materials: ['blackened steel'],
      colors: ['#1c1c1c', '#e8e3d9'],
      room: null,
    },
  },
  {
    filename: 'table_oak_coffee.jpg', kind: 'object',
    index: {
      caption: 'Solid oak coffee table with a tapered profile',
      objects: ['coffee table'],
      materials: ['oak'],
      colors: ['#b98d5e', '#7a5b3a'],
      room: 'living room',
    },
  },
  {
    filename: 'oak_floor_swatch.jpg', kind: 'material',
    index: {
      caption: 'Light oak plank flooring swatch with a matte finish',
      objects: [],
      materials: ['light oak', 'wood floor'],
      colors: ['#c8a878', '#a9895e'],
      room: null,
    },
  },
  {
    filename: 'plaster_warm_cream_close.jpg', kind: 'material',
    index: {
      caption: 'Close-up of warm cream plaster with a soft troweled texture',
      objects: [],
      materials: ['plaster'],
      colors: ['#e8ddc9', '#d4c6ac'],
      room: null,
    },
  },
  {
    filename: 'terracotta_swatch.jpg', kind: 'material',
    index: {
      caption: 'Warm terracotta plaster swatch',
      objects: [],
      materials: ['terracotta plaster'],
      colors: ['#b3603c', '#8f4a2e'],
      room: null,
    },
  },
  {
    filename: 'interior_belgian_townhouse.jpg', kind: 'spatial',
    index: {
      caption: 'Belgian townhouse room with high ceilings and pale oak herringbone floor',
      objects: ['tall window', 'radiator'],
      materials: ['oak herringbone', 'plaster'],
      colors: ['#ddd5c6', '#b09a76'],
      room: 'living room',
    },
  },
]

export function seedLibrary() {
  const cards: ReferenceCard[] = SEED.map((s, i) => ({
    id: `seed_${i}`,
    src: `/refs/sally/${s.filename}`,
    source: 'seed',
    kind: s.kind,
    note: s.index.caption,
    index: s.index,
    addedAt: Date.now(),
  }))
  useLibrary.getState().setAll(cards)
}
