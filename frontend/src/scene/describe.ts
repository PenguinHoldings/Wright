/**
 * describe_scene — a read-only, deterministic summary of the current scene, rendered as a
 * chat block. Lets the Resolver answer "what's in the room?" / "describe the living room"
 * without a vision model: it reads the same Scene IR the Mutator edits. Optionally scoped to
 * one region waypoint.
 */
import type { Scene, Vec2, ZoneNode } from './types'
import { surfaceLabels, regionLabels, prettyLabel, type WaypointRegistry } from './waypoints'

const categoryOf = (assetKey: string): string => assetKey.split('.')[0] ?? assetKey
const assetLabel = (assetKey: string): string => assetKey.split('.').slice(1).join(' ').replace(/_/g, ' ') || assetKey

function inPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    const hit = yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi
    if (hit) inside = !inside
  }
  return inside
}

function describeZone(scene: Scene, reg: WaypointRegistry, z: ZoneNode): string[] {
  const name = prettyLabel(regionLabels(reg, z.id)) ?? z.name
  const items = scene.items.filter((it) => inPolygon(it.position, z.polygon))
  const counts = new Map<string, number>()
  for (const it of items) counts.set(categoryOf(it.assetKey), (counts.get(categoryOf(it.assetKey)) ?? 0) + 1)
  const contents = items.length
    ? items.map((it) => assetLabel(it.assetKey)).join(', ')
    : 'empty'
  return [`• ${name} — floor: ${z.floorMaterial.name}; ${items.length} item${items.length === 1 ? '' : 's'}: ${contents}`]
}

/** Build the summary. `region` (a region waypoint name) scopes to one zone if given. */
export function describeScene(scene: Scene, reg: WaypointRegistry, region?: string | null): string {
  const lines: string[] = []
  const intensity = scene.lightingIntensity != null ? ` @ ${Math.round(scene.lightingIntensity * 100)}%` : ''
  const tod = scene.timeOfDay != null ? `, ${scene.timeOfDay.toFixed(0)}:00` : ''
  lines.push(`Lighting: ${scene.lighting}${intensity}${tod}`)

  // Scope to one zone only if the region waypoint actually resolves; otherwise describe the
  // whole scene (a region arg the model guessed wrong shouldn't yield an empty answer).
  const targetZoneId = region ? reg.regions[region]?.zoneId : null
  const scoped = !!targetZoneId
  const zones = scoped ? scene.zones.filter((z) => z.id === targetZoneId) : scene.zones

  lines.push('Rooms:')
  for (const z of zones) lines.push(...describeZone(scene, reg, z))

  if (!scoped) {
    const painted = scene.walls
      .map((w) => ({ label: prettyLabel(surfaceLabels(reg, w.id)) ?? w.id, mat: w.material.name }))
      .filter((w) => w.mat)
    if (painted.length) {
      lines.push('Walls:')
      for (const w of painted) lines.push(`• ${w.label} — ${w.mat}`)
    }
  }
  return lines.join('\n')
}
