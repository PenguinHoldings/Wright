import type { WrightScene } from './wright-types'

export interface RoomReadiness {
  zoneId: string
  name: string
  category: string
  present: string[]
  missing: string[]
  complete: boolean
}

const ROOM_ROLES: Record<string, Array<{ label: string; categories: string[]; tokens?: string[] }>> = {
  living: [
    { label: 'primary seating', categories: ['sofa'] },
    { label: 'secondary seating', categories: ['armchair', 'chair'] },
    { label: 'reachable surface', categories: ['table', 'stool'] },
    { label: 'rug', categories: ['rug'] },
    { label: 'storage', categories: ['console', 'shelf'] },
    { label: 'room lighting', categories: ['floor_lamps', 'lamp'] },
  ],
  bedroom: [
    { label: 'bed', categories: ['bed'] }, { label: 'bedside surface', categories: ['nightstand'] },
    { label: 'clothes storage', categories: ['wardrobe'] }, { label: 'room lighting', categories: ['floor_lamps', 'lamp'] },
  ],
  dining: [
    { label: 'dining table', categories: ['dining_table'] }, { label: 'dining seating', categories: ['dining_chair'] },
    { label: 'room lighting', categories: ['floor_lamps', 'lamp'] },
  ],
  office: [
    { label: 'desk', categories: ['desk'] }, { label: 'task chair', categories: ['chair'] },
    { label: 'storage', categories: ['shelf', 'console'] }, { label: 'room lighting', categories: ['floor_lamps', 'lamp'] },
  ],
  kitchen: [
    { label: 'base cabinets', categories: ['cabinet'], tokens: ['base'] },
    { label: 'refrigeration', categories: ['appliance'], tokens: ['fridge', 'refrigerator'] },
    { label: 'cooking', categories: ['appliance'], tokens: ['cooker', 'oven', 'hob'] },
    { label: 'sink', categories: ['cabinet'], tokens: ['sink'] },
  ],
  bathroom: [
    { label: 'toilet', categories: ['sanitary'], tokens: ['toilet', 'wc'] },
    { label: 'basin', categories: ['sanitary'], tokens: ['basin', 'vanity'] },
    { label: 'shower or bath', categories: ['sanitary'], tokens: ['shower', 'bath'] },
    { label: 'storage', categories: ['console', 'shelf', 'cabinet'] },
    { label: 'room lighting', categories: ['floor_lamps', 'lamp'] },
  ],
}

function inPolygon(point: [number, number], polygon: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!
    const [xj, yj] = polygon[j]!
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function sceneSummary(scene: WrightScene) {
  const zoneOf = (point: [number, number]) => scene.zones.find((zone) => inPolygon(point, zone.polygon))?.id ?? null
  return {
    name: scene.name,
    lighting: scene.lighting,
    lighting_intensity: scene.lightingIntensity,
    time_of_day: scene.timeOfDay,
    zones: scene.zones.map((zone) => {
      const xs = zone.polygon.map((point) => point[0])
      const ys = zone.polygon.map((point) => point[1])
      return {
        id: zone.id, name: zone.name, category: zone.category, floor: zone.floorMaterial.name,
        size_m: `${(Math.max(...xs) - Math.min(...xs)).toFixed(1)}×${(Math.max(...ys) - Math.min(...ys)).toFixed(1)}`,
        bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        items: scene.items.filter((item) => inPolygon(item.position, zone.polygon)).map((item) => item.assetKey),
      }
    }),
    walls: scene.walls.map((wall) => ({ id: wall.id, semantic: wall.semantic, exterior: wall.exterior, material: wall.material.name, from: wall.start, to: wall.end })),
    slabs: (scene.slabs ?? []).map((slab) => ({
      id: slab.id, name: slab.name, zone: slab.zoneId ?? null, material: slab.material.name,
      elevation: slab.elevation, thickness: slab.thickness, polygon: slab.polygon,
    })),
    ceilings: (scene.ceilings ?? []).map((ceiling) => ({
      id: ceiling.id, name: ceiling.name, zone: ceiling.zoneId ?? null, material: ceiling.material.name,
      height: ceiling.height ?? null, polygon: ceiling.polygon,
    })),
    openings: scene.openings.flatMap((opening) => {
      const wall = scene.walls.find((candidate) => candidate.id === opening.wallId)
      if (!wall) return []
      return [{
        id: opening.id, type: opening.type, wall: opening.wallId,
        at: [wall.start[0] + (wall.end[0] - wall.start[0]) * opening.position, wall.start[1] + (wall.end[1] - wall.start[1]) * opening.position],
        width: opening.width,
      }]
    }),
    items: scene.items.map((item) => ({
      id: item.id, asset: item.assetKey, zone: zoneOf(item.position), position: item.position,
      rotation: item.rotation, size: [item.dimensions.width, item.dimensions.depth], retained: item.retained === true,
    })),
    annotations: scene.annotations?.map((annotation) => ({ id: annotation.id, kind: annotation.kind, wall: annotation.wallId ?? null, note: annotation.note })),
    room_readiness: roomReadiness(scene),
  }
}

export function roomReadiness(scene: WrightScene): RoomReadiness[] {
  return scene.zones.map((zone) => {
    const items = scene.items.filter((item) => inPolygon(item.position, zone.polygon))
    const roles = ROOM_ROLES[zone.category] ?? []
    const matches = (role: (typeof roles)[number]) => items.some((item) => {
      const category = item.assetKey.split('.')[0] ?? ''
      return role.categories.includes(category) && (!role.tokens || role.tokens.some((token) => item.assetKey.toLowerCase().includes(token)))
    })
    const present = roles.filter(matches).map((role) => role.label)
    const missing = roles.filter((role) => !matches(role)).map((role) => role.label)
    return { zoneId: zone.id, name: zone.name, category: zone.category, present, missing, complete: roles.length > 0 && missing.length === 0 }
  })
}

export function polygonArea(polygon: [number, number][]): number {
  let sum = 0
  for (let index = 0; index < polygon.length; index += 1) {
    const point = polygon[index]!
    const next = polygon[(index + 1) % polygon.length]!
    sum += point[0] * next[1] - next[0] * point[1]
  }
  return Math.abs(sum) / 2
}

export interface BillLine { label: string; quantity: number; unit: 'each' | 'm²'; price: number | null; subtotal: number | null; url?: string }

export function billFor(scene: WrightScene): { lines: BillLine[]; total: number; unpriced: number } {
  const lines: BillLine[] = []
  for (const zone of scene.zones) {
    const quantity = Math.ceil(polygonArea(zone.polygon) * 1.1 * 10) / 10
    const product = zone.floorMaterial.product
    const price = product?.price_egp ?? null
    lines.push({ label: `${zone.name} · ${zone.floorMaterial.name}`, quantity, unit: 'm²', price, subtotal: price == null ? null : price * quantity, url: product?.url })
  }
  for (const item of scene.items) {
    const price = item.product?.price_egp ?? null
    lines.push({ label: item.product?.title ?? item.assetKey, quantity: 1, unit: 'each', price, subtotal: price, url: item.product?.url })
  }
  return {
    lines,
    total: lines.reduce((sum, line) => sum + (line.subtotal ?? 0), 0),
    unpriced: lines.filter((line) => line.price == null).length,
  }
}

export function describeScene(scene: WrightScene): string {
  return `${scene.name}: ${scene.zones.length} rooms, ${scene.walls.length} walls, ${scene.openings.length} openings, ${scene.items.length} placed items and ${scene.annotations?.length ?? 0} construction notes.`
}
