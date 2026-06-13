/**
 * Demo seed — Sally's pre-curated reference board. Composition is editorial: a central
 * cluster of source/mood references at hero scale, an object row below at smaller scale,
 * a material column to the right, and one spatial reference top-left as an anchor. Sizes
 * are deliberately mixed (170 / 220 / 280) so the canvas has rhythm. All rotations are
 * 0 — restraint, not crafty-tilted polaroids.
 *
 * Image paths point at /refs/sally/* — drop your jpgs there with the matching filenames
 * and extract.ts will write the right notes.
 */
import { useBoard, type ReferenceCard } from './board-store'
import { extractFromFilename } from './extract'

interface SeedSpec {
  filename: string
  x: number
  y: number
  width: number
}

const SEED: SeedSpec[] = [
  // Anchor — top-left, spatial reference
  { filename: 'loft_section_sketch.jpg',         x:  80, y:  90, width: 240 },

  // Hero cluster — center, source + mood (the aesthetic core)
  { filename: 'wearstler_hotel_bel_air.jpg',     x: 380, y:  60, width: 280 },
  { filename: 'vanduysen_townhouse.jpg',         x: 700, y: 120, width: 240 },
  { filename: 'mood_late_afternoon_loft.jpg',    x: 970, y:  80, width: 220 },

  // Object row — below the hero cluster
  { filename: 'sofa_leather_low_slung.jpg',      x: 200, y: 510, width: 220 },
  { filename: 'chair_reading_holdovers.jpg',     x: 460, y: 530, width: 190 },
  { filename: 'lamp_black_floor.jpg',            x: 690, y: 510, width: 170 },
  { filename: 'table_oak_coffee.jpg',            x: 900, y: 530, width: 210 },

  // Material column — right edge, smaller tonal swatches
  { filename: 'oak_floor_swatch.jpg',            x: 1250, y:  80, width: 170 },
  { filename: 'plaster_warm_cream_close.jpg',    x: 1270, y: 320, width: 170 },
  { filename: 'terracotta_swatch.jpg',           x: 1250, y: 560, width: 170 },

  // Secondary anchor — bottom-left, spatial reference
  { filename: 'interior_belgian_townhouse.jpg',  x: 110, y: 460, width: 220 },
]

export function seedSallysBoard() {
  const cards: ReferenceCard[] = SEED.map((s, i) => {
    const { kind, note } = extractFromFilename(s.filename)
    return {
      id: `seed_${i}`,
      src: `/refs/sally/${s.filename}`,
      x: s.x,
      y: s.y,
      rotation: 0,
      width: s.width,
      kind,
      note,
      noteAnimatedAt: Date.now(), // suppress entrance animation for seed cards
      addedAt: Date.now(),
      z: i + 1,
    }
  })
  useBoard.getState().setAll(cards)
}
