/**
 * Serialization — projecting the Scene IR into the two views downstream stages need.
 *
 *  - sceneSummary(): compact JSON the Resolver receives as context (cheap, token-light).
 *  - renderDescription(): faithful natural-language description of the LIVE scene state
 *    for the Render stage. Replaces the old hardcoded prompt — the render now reflects
 *    exactly what the designer built (main.tex §3.4: "render reads from the scene").
 */
import type { Scene, Vec2 } from './types'

export interface SceneSummary {
  name: string
  lighting: string
  lighting_intensity?: number
  time_of_day?: number
  /** `size_m` is "W×D"; `items` is the asset keys INSIDE this zone — the resolver's room
   *  awareness. Without it the model can't tell which room a raw [x, y] falls in, so it
   *  places duplicates ("the kitchen already had a stool") and can't reason about fit. */
  zones: { id: string; name: string; category: string; floor: string; size_m: string; items: string[] }[]
  walls: { id: string; semantic?: string; exterior: boolean; material: string }[]
  items: { id: string; asset: string; zone: string | null; position: [number, number]; rotation: number }[]
  /** Construction-intent markup already on the scene — so the model doesn't re-annotate the
   *  same wall/point twice. Omitted when there are none. */
  annotations?: { id: string; kind: string; wall: string | null; note?: string }[]
}

function inPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    const hit = yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi
    if (hit) inside = !inside
  }
  return inside
}

export function sceneSummary(scene: Scene): SceneSummary {
  const zoneOf = (p: Vec2): string | null =>
    scene.zones.find((z) => inPolygon(p, z.polygon))?.id ?? null
  const annotations = (scene.annotations ?? []).map((n) => ({
    id: n.id, kind: n.kind, wall: n.wallId ?? zoneOf(n.position), note: n.note,
  }))
  return {
    name: scene.name,
    lighting: scene.lighting,
    lighting_intensity: scene.lightingIntensity,
    time_of_day: scene.timeOfDay,
    zones: scene.zones.map((z) => {
      const xs = z.polygon.map((p) => p[0]), ys = z.polygon.map((p) => p[1])
      return {
        id: z.id, name: z.name, category: z.category, floor: z.floorMaterial.name,
        size_m: `${(Math.max(...xs) - Math.min(...xs)).toFixed(1)}×${(Math.max(...ys) - Math.min(...ys)).toFixed(1)}`,
        items: scene.items.filter((it) => inPolygon(it.position, z.polygon)).map((it) => it.assetKey),
      }
    }),
    walls: scene.walls.map((w) => ({ id: w.id, semantic: w.semantic, exterior: w.exterior, material: w.material.name })),
    items: scene.items.map((it) => ({ id: it.id, asset: it.assetKey, zone: zoneOf(it.position), position: it.position, rotation: it.rotation })),
    ...(annotations.length ? { annotations } : {}),
  }
}

const LIGHTING_PHRASE: Record<string, string> = {
  golden_hour: 'warm golden-hour light raking through the windows',
  midday: 'bright neutral midday daylight',
  evening: 'warm evening light with soft interior pools of lamplight',
  soft_diffuse: 'soft diffuse overcast daylight',
}

/** Build a faithful prose description of the current scene for the render prompt. */
export function renderDescription(scene: Scene): string {
  const parts: string[] = []

  const floors = scene.zones.map((z) => `${z.name} with ${z.floorMaterial.name} floor`)
  parts.push(`A residential apartment. Rooms: ${floors.join('; ')}.`)

  const finishedWalls = scene.walls.filter((w) => w.material.name !== 'white plaster')
  if (finishedWalls.length) {
    const wallDesc = finishedWalls.map((w) => `the ${(w.semantic ?? w.id).replace(/_/g, ' ')} in ${w.material.texture ?? w.material.name}`)
    parts.push(`Wall finishes: ${wallDesc.join('; ')}.`)
  }

  if (scene.items.length) {
    const itemDesc = scene.items.map((it) => it.assetKey.split('.').pop()?.replace(/_/g, ' ') ?? it.assetKey)
    parts.push(`Furnished with: ${itemDesc.join(', ')}.`)
  }

  if (scene.timeOfDay != null) {
    const h = Math.round(scene.timeOfDay)
    const tod = h < 6 || h > 19 ? 'night' : h < 9 ? 'early morning' : h < 12 ? 'morning' : h < 15 ? 'midday' : h < 18 ? 'afternoon' : 'sunset'
    parts.push(`Time of day: ${tod} (around ${h}:00), with the sun angled accordingly.`)
  } else {
    parts.push(`Lit by ${LIGHTING_PHRASE[scene.lighting] ?? scene.lighting}.`)
  }
  if (scene.lightingIntensity != null && scene.lightingIntensity < 0.95) {
    parts.push(`Lighting is dimmed to about ${Math.round(scene.lightingIntensity * 100)}%.`)
  }
  return parts.join(' ')
}
