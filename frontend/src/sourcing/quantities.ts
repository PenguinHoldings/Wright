/**
 * Quantities — the scene IR priced by geometry. This is the differentiator of the Bill:
 * finishes aren't a list of names, they're computed areas/volumes off the live scene
 * (wall solid area net of openings, floor polygon area), so every EGP figure downstream
 * is a real quantity a contractor can be held to.
 */
import type { Scene, WallNode, ZoneNode, OpeningNode, BoundProduct } from '../scene/types'
import { materialKind } from '../render3d/textures'
import { wallPieces } from '../render3d/wall-segments'

/** Paint coverage assumption (two coats, typical emulsion). */
export const COVERAGE_M2_PER_L = 10
/** Flooring order overage for cuts/waste. */
export const FLOORING_WASTE = 1.1

/** True polygon area (shoelace) — same figure the floor hover callout shows. */
export function zoneFloorArea(zone: ZoneNode): number {
  const poly = zone.polygon
  let sum = 0
  for (let i = 0; i < poly.length; i++) {
    const [x, y] = poly[i]
    const [nx, ny] = poly[(i + 1) % poly.length]
    sum += x * ny - nx * y
  }
  return Math.abs(sum) / 2
}

/** Paintable/coverable wall area: the sum of SOLID pieces (openings genuinely excluded —
 *  reuses the exact geometry the renderer builds, so the bill can't drift from the render). */
export function wallSolidArea(wall: WallNode, openings: OpeningNode[]): number {
  return wallPieces(wall, openings)
    .filter((p) => p.kind === 'solid')
    .reduce((sum, p) => sum + p.width * (p.y1 - p.y0), 0)
}

/** Litres of paint for an area, whole tins of a litre — rounded up per material row. */
export const paintLitres = (areaM2: number): number => Math.ceil(areaM2 / COVERAGE_M2_PER_L)

/** Flooring order quantity in m² including the waste factor. */
export const flooringM2 = (areaM2: number): number => Math.ceil(areaM2 * FLOORING_WASTE * 10) / 10

export interface FinishLine {
  /** Material display name, e.g. "warm terracotta plaster". */
  material: string
  /** Where it applies. */
  surfaces: 'walls' | 'floors'
  /** Human location summary, e.g. "3 walls" / "Living Room, Kitchen". */
  where: string
  /** Net measured area in m² (before waste). */
  areaM2: number
  /** Purchase quantity + unit derived from the material class:
   *  paintable (plaster/paint) → litres; everything else → m² of covering. */
  qty: number
  unit: 'L' | 'm²'
  /** Real product bound to this surface's material (B.3). When present the Bill prices the line
   *  exactly (qty × product per-unit price) instead of the graded estimate. */
  product?: BoundProduct
}

/** Aggregate the scene into purchasable finish lines, grouped by material name.
 *  Walls group across the unit (a colour is bought once); floors group by material
 *  with the zone names carried for the "where". */
export function finishLines(scene: Scene): FinishLine[] {
  const lines: FinishLine[] = []

  const wallsByMat = new Map<string, { area: number; count: number; product?: BoundProduct }>()
  for (const wall of scene.walls) {
    const area = wallSolidArea(wall, scene.openings)
    if (area <= 0.01) continue
    const key = wall.material.name
    const cur = wallsByMat.get(key) ?? { area: 0, count: 0 }
    cur.area += area
    cur.count += 1
    cur.product ??= wall.material.product  // first bound product for this material wins
    wallsByMat.set(key, cur)
  }
  for (const [material, { area, count, product }] of wallsByMat) {
    const paintable = materialKind(material) === 'plaster'
    lines.push({
      material,
      surfaces: 'walls',
      where: `${count} wall${count === 1 ? '' : 's'}`,
      areaM2: Math.round(area * 10) / 10,
      qty: paintable ? paintLitres(area) : Math.ceil(area * 10) / 10,
      unit: paintable ? 'L' : 'm²',
      product,
    })
  }

  const floorsByMat = new Map<string, { area: number; zones: string[]; product?: BoundProduct }>()
  for (const zone of scene.zones) {
    const area = zoneFloorArea(zone)
    if (area <= 0.01) continue
    const key = zone.floorMaterial.name
    const cur = floorsByMat.get(key) ?? { area: 0, zones: [] }
    cur.area += area
    cur.zones.push(zone.name)
    cur.product ??= zone.floorMaterial.product
    floorsByMat.set(key, cur)
  }
  for (const [material, { area, zones, product }] of floorsByMat) {
    lines.push({
      material,
      surfaces: 'floors',
      where: zones.join(', '),
      areaM2: Math.round(area * 10) / 10,
      qty: flooringM2(area),
      unit: 'm²',
      product,
    })
  }

  return lines
}
