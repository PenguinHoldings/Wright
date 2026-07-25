/**
 * Construction intent (W7) — the metadata and quantity derivation behind the annotation
 * layer. This is what turns a furnished scene into a *buildable* one: each annotation kind
 * knows how it renders (colour/label), whether it needs structural sign-off, and what it
 * contributes to the Bill and the scope of work.
 *
 * The rule the plan fixes ("Wright quantifies and specifies; humans certify"): a wall
 * removal is always flagged structural-verification-required. We quantify the demolition
 * and the point counts; we never certify that a wall is safe to take down.
 */
import type { AnnotationKind, AnnotationNode, Scene, WallNode } from './types'

export interface AnnotationMeta {
  /** Short human label for the markup chip + scope line. */
  label: string
  /** Marker colour (hex) in the viewport overlay. */
  color: string
  /** True = attaches to a wall (needs a wallId). False = a free point in a room. */
  onWall: boolean
  /** Default mounting height up the wall, metres (undefined for floor/ceiling points). */
  height?: number
  /** Demolition and structural work needs a human engineer to certify. */
  structural?: boolean
  /** Single-word unit for the scope quantity ("point", "unit", "m²"). */
  unit: string
}

export const ANNOTATION_META: Record<AnnotationKind, AnnotationMeta> = {
  remove_wall: { label: 'Remove wall', color: '#D64545', onWall: true, structural: true, unit: 'm²' },
  add_outlet: { label: 'Power outlet', color: '#3B7DD8', onWall: true, height: 0.3, unit: 'point' },
  add_switch: { label: 'Light switch', color: '#3B7DD8', onWall: true, height: 1.1, unit: 'point' },
  light_point: { label: 'Light point', color: '#E0A93B', onWall: false, unit: 'point' },
  ac_unit: { label: 'AC unit', color: '#2FA8A0', onWall: true, height: 2.2, unit: 'unit' },
  drainage_point: { label: 'Drainage point', color: '#8C6F4A', onWall: false, unit: 'point' },
  plumbing_point: { label: 'Plumbing point', color: '#8C6F4A', onWall: true, height: 0.5, unit: 'point' },
}

/** The accepted annotation kinds, for validating a tool call. */
export const ANNOTATION_KINDS = Object.keys(ANNOTATION_META) as AnnotationKind[]

export const isAnnotationKind = (k: string): k is AnnotationKind => k in ANNOTATION_META

const wallLength = (w: WallNode): number => Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1])

/** Demolition area (m²) of a remove_wall annotation — the wall's face area, the number a
 *  demolition crew is quoted on. Height comes from the referenced wall. */
export function removalArea(scene: Scene, ann: AnnotationNode): number {
  const wall = scene.walls.find((w) => w.id === ann.wallId)
  if (!wall) return 0
  return Math.round(wallLength(wall) * wall.height * 10) / 10
}

export interface ConstructionLine {
  kind: AnnotationKind
  label: string
  /** How many of this kind (points/units), or the total demolition m² for remove_wall. */
  qty: number
  unit: string
  structural: boolean
  /** Human "where" summary — e.g. "3 points" or "living_kitchen_divider (10.8 m²)". */
  where: string
}

/**
 * Aggregate the scene's annotations into construction line items — points grouped by kind,
 * wall removals summed by demolition area. This is the bridge from the markup layer into
 * both the Bill (a labour/works register) and the scope of work.
 */
export function constructionLines(scene: Scene): ConstructionLine[] {
  const anns = scene.annotations ?? []
  if (!anns.length) return []
  const lines: ConstructionLine[] = []

  // Wall removals: one line, summed demolition area, always structural.
  const removals = anns.filter((a) => a.kind === 'remove_wall')
  if (removals.length) {
    const area = Math.round(removals.reduce((s, a) => s + removalArea(scene, a), 0) * 10) / 10
    lines.push({
      kind: 'remove_wall',
      label: ANNOTATION_META.remove_wall.label,
      qty: area,
      unit: 'm²',
      structural: true,
      where: `${removals.length} wall${removals.length === 1 ? '' : 's'} (${area} m²)`,
    })
  }

  // Point kinds: one line per kind, counted.
  for (const kind of ANNOTATION_KINDS) {
    if (kind === 'remove_wall') continue
    const of = anns.filter((a) => a.kind === kind)
    if (!of.length) continue
    const meta = ANNOTATION_META[kind]
    lines.push({
      kind,
      label: meta.label,
      qty: of.length,
      unit: meta.unit,
      structural: !!meta.structural,
      where: `${of.length} ${meta.unit}${of.length === 1 ? '' : 's'}`,
    })
  }

  return lines
}
