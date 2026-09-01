import type { WrightScene } from './wright-types'

export type ResolverEdit = Record<string, unknown> & { kind: string; actor: 'user' | 'agent' }

const moved = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.001
const rotated = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180) > 0.1
const pointList = (points: [number, number][]) => points.map((point) => point.map((value) => Number(value.toFixed(3))))

/** Convert scene changes since Wright last looked into the resolver's existing edit vocabulary. */
export function diffManualEdits(before: WrightScene, after: WrightScene): ResolverEdit[] {
  const edits: ResolverEdit[] = []
  const oldItems = new Map(before.items.map((item) => [item.id, item]))
  const nextItems = new Map(after.items.map((item) => [item.id, item]))
  for (const item of after.items) {
    const previous = oldItems.get(item.id)
    if (!previous) {
      edits.push({ kind: 'place_object', itemId: item.id, assetKey: item.assetKey, category: item.assetKey.split('.')[0], where: `at ${item.position.map((value) => value.toFixed(2)).join(',')}`, actor: 'user' })
      continue
    }
    if (moved(previous.position, item.position)) edits.push({ kind: 'move_object', itemId: item.id, target: item.position.map((value) => Number(value.toFixed(3))).join(','), actor: 'user' })
    if (rotated(previous.rotation, item.rotation)) edits.push({ kind: 'rotate_object', itemId: item.id, assetKey: item.assetKey, degrees: Number((item.rotation - previous.rotation).toFixed(1)), actor: 'user' })
    if (previous.retained !== item.retained) edits.push({ kind: 'set_item_retained', itemId: item.id, assetKey: item.assetKey, retained: item.retained === true, actor: 'user' })
  }
  for (const item of before.items) if (!nextItems.has(item.id)) edits.push({ kind: 'delete_object', itemId: item.id, assetKey: item.assetKey, actor: 'user' })

  const oldZones = new Map(before.zones.map((zone) => [zone.id, zone]))
  const nextZones = new Map(after.zones.map((zone) => [zone.id, zone]))
  for (const zone of after.zones) {
    const previous = oldZones.get(zone.id)
    if (!previous) {
      edits.push({ kind: 'geometry', target: zone.id, change: `room added (${zone.name}, ${zone.category})`, actor: 'user' })
      continue
    }
    if (previous.floorMaterial.name !== zone.floorMaterial.name || previous.floorMaterial.color !== zone.floorMaterial.color) {
      edits.push({ kind: 'floor_material', region: zone.id, material: zone.floorMaterial.name, actor: 'user' })
    }
    if (JSON.stringify(pointList(previous.polygon)) !== JSON.stringify(pointList(zone.polygon))) {
      edits.push({ kind: 'geometry', target: zone.id, change: 'room boundary changed', actor: 'user' })
    }
    if (previous.name !== zone.name || previous.category !== zone.category) {
      edits.push({ kind: 'geometry', target: zone.id, change: `room identity changed to ${zone.name} (${zone.category})`, actor: 'user' })
    }
    if (previous.ceiling?.name !== zone.ceiling?.name || previous.ceiling?.color !== zone.ceiling?.color) {
      edits.push({ kind: 'geometry', target: zone.id, change: `ceiling finish changed to ${zone.ceiling?.name ?? 'unspecified'}`, actor: 'user' })
    }
  }
  for (const zone of before.zones) if (!nextZones.has(zone.id)) edits.push({ kind: 'geometry', target: zone.id, change: 'room removed', actor: 'user' })

  const surfaceChanges = <T extends { id: string; name: string; polygon: [number, number][]; material: { name: string; color: string }; zoneId?: string }>(
    kind: 'slab' | 'ceiling', previousList: T[], nextList: T[],
  ) => {
    const previousStandalone = previousList.filter((surface) => !surface.zoneId)
    const nextStandalone = nextList.filter((surface) => !surface.zoneId)
    const previousById = new Map(previousStandalone.map((surface) => [surface.id, surface]))
    const nextById = new Map(nextStandalone.map((surface) => [surface.id, surface]))
    for (const surface of nextStandalone) {
      const previous = previousById.get(surface.id)
      if (!previous) { edits.push({ kind: 'geometry', target: surface.id, change: `${kind} added (${surface.name})`, actor: 'user' }); continue }
      const geometryChanged = JSON.stringify(pointList(previous.polygon)) !== JSON.stringify(pointList(surface.polygon))
      const materialChanged = previous.material.name !== surface.material.name || previous.material.color !== surface.material.color
      if (geometryChanged || materialChanged || JSON.stringify(previous) !== JSON.stringify(surface)) {
        edits.push({ kind: 'geometry', target: surface.id, change: `${kind} changed${materialChanged ? ` to ${surface.material.name}` : ''}`, actor: 'user' })
      }
    }
    for (const surface of previousStandalone) if (!nextById.has(surface.id)) edits.push({ kind: 'geometry', target: surface.id, change: `${kind} removed`, actor: 'user' })
  }
  surfaceChanges('slab', before.slabs ?? [], after.slabs ?? [])
  surfaceChanges('ceiling', before.ceilings ?? [], after.ceilings ?? [])

  const oldWalls = new Map(before.walls.map((wall) => [wall.id, wall]))
  for (const wall of after.walls) {
    const previous = oldWalls.get(wall.id)
    if (!previous) {
      edits.push({ kind: 'geometry', target: wall.id, change: 'wall added', actor: 'user' })
      continue
    }
    if (previous.material.name !== wall.material.name || previous.material.color !== wall.material.color) {
      edits.push({ kind: 'wall_material', wall: wall.id, material: wall.material.name, actor: 'user' })
    }
    if (moved(previous.start, wall.start) || moved(previous.end, wall.end)) {
      edits.push({ kind: 'geometry', target: wall.id, change: 'wall endpoints changed', actor: 'user' })
    }
  }
  for (const wall of before.walls) if (!after.walls.some((candidate) => candidate.id === wall.id)) edits.push({ kind: 'geometry', target: wall.id, change: 'wall removed', actor: 'user' })

  const oldOpenings = new Map(before.openings.map((opening) => [opening.id, opening]))
  for (const opening of after.openings) {
    const previous = oldOpenings.get(opening.id)
    if (!previous) edits.push({ kind: 'opening', target: opening.id, change: `${opening.type} added to ${opening.wallId}`, actor: 'user' })
    else if (JSON.stringify(previous) !== JSON.stringify(opening)) edits.push({ kind: 'opening', target: opening.id, change: `${opening.type} changed on ${opening.wallId}`, actor: 'user' })
  }
  for (const opening of before.openings) if (!after.openings.some((candidate) => candidate.id === opening.id)) edits.push({ kind: 'opening', target: opening.id, change: `${opening.type} removed from ${opening.wallId}`, actor: 'user' })

  const oldAnnotations = new Set((before.annotations ?? []).map((annotation) => annotation.id))
  for (const annotation of after.annotations ?? []) if (!oldAnnotations.has(annotation.id)) edits.push({ kind: 'annotate_construction', annotationKind: annotation.kind, where: annotation.wallId ?? annotation.position.join(','), actor: 'user' })
  if (before.lighting !== after.lighting) edits.push({ kind: 'lighting', preset: after.lighting, actor: 'user' })
  if (before.lightingIntensity !== after.lightingIntensity) edits.push({ kind: 'lighting_intensity', level: after.lightingIntensity, actor: 'user' })
  if (before.timeOfDay !== after.timeOfDay) edits.push({ kind: 'time_of_day', hour: after.timeOfDay, actor: 'user' })
  return edits.slice(-12)
}

export function toolCallEdit(name: string, args: Record<string, unknown>, detail = ''): ResolverEdit {
  const edit: ResolverEdit = { kind: name, actor: 'agent', ...args }
  if (detail) edit.detail = detail
  return edit
}
