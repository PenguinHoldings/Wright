/**
 * Serialization — projecting the Scene IR into the two views downstream stages need.
 *
 *  - sceneSummary(): compact JSON the Resolver receives as context (cheap, token-light).
 *  - renderDescription(): faithful natural-language description of the LIVE scene state
 *    for the Render stage. Replaces the old hardcoded prompt — the render now reflects
 *    exactly what the designer built (main.tex §3.4: "render reads from the scene").
 */
import type { Scene } from './types'

export interface SceneSummary {
  name: string
  lighting: string
  zones: { id: string; name: string; category: string; floor: string }[]
  walls: { id: string; semantic?: string; exterior: boolean; material: string }[]
  items: { id: string; asset: string; position: [number, number]; rotation: number }[]
}

export function sceneSummary(scene: Scene): SceneSummary {
  return {
    name: scene.name,
    lighting: scene.lighting,
    zones: scene.zones.map((z) => ({ id: z.id, name: z.name, category: z.category, floor: z.floorMaterial.name })),
    walls: scene.walls.map((w) => ({ id: w.id, semantic: w.semantic, exterior: w.exterior, material: w.material.name })),
    items: scene.items.map((it) => ({ id: it.id, asset: it.assetKey, position: it.position, rotation: it.rotation })),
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

  parts.push(`Lit by ${LIGHTING_PHRASE[scene.lighting] ?? scene.lighting}.`)
  return parts.join(' ')
}
