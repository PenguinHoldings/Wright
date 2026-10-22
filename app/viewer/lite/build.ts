/**
 * SceneModel → a plain three.js group, for the phone's light 3D. The same scene the full studio
 * builds (to-pascal.ts), drawn with boxes, recipes and the products' own models, and nothing else:
 * no editor nodes, no post-processing, no node materials to compile.
 *
 * Plan space is x east / y north (metres); three.js is x east / y up / z south: plan (x, y) →
 * (x, -y). Headings: 0 = front faces north; rotation.y = 180° − heading (as in to-pascal.ts).
 */
import { evaluateRecipe } from '@pascal-app/core/procedural-items'
import type { SceneDecor, SceneFixture, SceneItem, SceneModel } from '@wright/engine'
import { RECIPES } from '@wright/engine/recipes'
import type { UnitDress } from '@wright/engine/unit-scene'
import UNIT_MODELS from '@/lib/unit-models.json'
import { BoxGeometry, BufferGeometry, CylinderGeometry, Euler, Group, Matrix4, Mesh, Quaternion, Shape, ShapeGeometry, Vector2, Vector3, type Material, type Object3D } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { NodeTarget } from '../to-pascal'
import type { LiteMaterials } from './materials'

const headingToRotationY = (heading: number) => ((180 - heading) * Math.PI) / 180

/** UVs in metres, projected along each face's dominant axis (as Pascal's recipe geometry). */
function metreUVs(g: BufferGeometry) {
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), uv = g.getAttribute('uv')
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i))
    uv.setXY(i, nx > ny && nx > nz ? pos.getZ(i) : pos.getX(i), ny > nx && ny > nz ? pos.getZ(i) : pos.getY(i))
  }
}

/** A real model to fetch and put in place of a piece's recipe once it arrives. */
export interface AssetJob {
  url: string
  /** Where else the same model is served (our API), if the first place fails. */
  fallback: string | null
  /** The recipe standing in until the model arrives (removed then), if any. */
  standIn: Object3D | null
  position: [number, number, number]
  rotationY: number
  scale: [number, number, number]
  target: NodeTarget | null
  nodeId: string | null
}

export interface LiteScene {
  group: Group
  assets: AssetJob[]
  dispose: () => void
}

/** The geometries of the build in progress, so each build disposes only its own. */
let building: BufferGeometry[] = []
const track = <G extends BufferGeometry>(g: G): G => { building.push(g); return g }

/** A recipe's shapes, merged into one mesh per colour slot. */
function recipeObject(recipeId: string, params: Record<string, number>, materialFor: (slot: string) => Material): Group {
  const recipe = RECIPES[recipeId as keyof typeof RECIPES]
  const group = new Group()
  if (!recipe) return group
  const evaluation = evaluateRecipe(recipe as never, params)
  const bySlot = new Map<string, BufferGeometry[]>()
  for (const shape of evaluation.shapes) {
    const [w, h, d] = shape.size
    const source = shape.primitive === 'roundedBox' ? new RoundedBoxGeometry(w, h, d, 2, shape.radius ?? 0.02)
      : shape.primitive === 'cylinder' ? new CylinderGeometry(0.5, 0.5, 1, 16, 1) : new BoxGeometry(w, h, d)
    if (shape.primitive === 'cylinder') source.scale(w, h, d)
    const g = source.index ? source.toNonIndexed() : source
    if (g !== source) source.dispose()
    g.clearGroups()
    metreUVs(g)
    g.applyMatrix4(new Matrix4().compose(new Vector3(...shape.position), new Quaternion().setFromEuler(new Euler(...shape.rotation)), new Vector3(1, 1, 1)))
    bySlot.set(shape.slot, [...(bySlot.get(shape.slot) ?? []), g])
  }
  for (const [slot, list] of bySlot) {
    const merged = mergeGeometries(list, false)
    for (const g of list) g.dispose()
    if (!merged) continue
    track(merged)
    group.add(new Mesh(merged, materialFor(slot)))
  }
  return group
}

function place(o: Object3D, at: [number, number], elevation: number, heading: number) {
  o.position.set(at[0], elevation, -at[1])
  o.rotation.y = headingToRotationY(heading)
}

/**
 * How a real model is scaled to the size the design needs (to-pascal.ts assetScale), from the model's
 * own size the scene carries (scene.ts assetFit): a product stretches to the size ordered, a scan
 * keeps its proportions unless it was made to stretch.
 */
function assetScale(asset: NonNullable<SceneItem['asset']>, dims: SceneItem['dims'], fit: { assetBox?: SceneItem['dims']; stretch?: boolean }): [number, number, number] {
  const m = fit.assetBox ?? dims
  if (asset.kind === 'library' && !fit.stretch) {
    const s = Math.min(dims.w / m.w, dims.d / m.d, dims.h / m.h)
    return [s, s, s]
  }
  return [dims.w / m.w, dims.h / m.h, dims.d / m.d]
}

/** The unit pages' models are on R2 (backend/scripts/unit_models.py); the rest come through our API. */
const ON_R2 = { ikea: new Set<string>(UNIT_MODELS.ikea), gen: new Set<string>((UNIT_MODELS as { gen?: string[] }).gen ?? []) }
const apiUrl = (asset: NonNullable<SceneItem['asset']>) => `/api/models/${asset.kind}/${asset.id}.glb`
const modelUrl = (asset: NonNullable<SceneItem['asset']>) => {
  if (!UNIT_MODELS.base) return apiUrl(asset)
  if (asset.kind === 'ikea' && ON_R2.ikea.has(asset.id)) return `${UNIT_MODELS.base}/models/ikea/${asset.id}.glb`
  // A mesh made from the product's photo, in its own colours (no tint suffix).
  if (asset.kind === 'library' && ON_R2.gen.has(asset.id)) return `${UNIT_MODELS.base}/models/gen/${asset.id}.glb`
  return apiUrl(asset)
}
const fallbackUrl = (asset: NonNullable<SceneItem['asset']>) => (modelUrl(asset) === apiUrl(asset) ? null : apiUrl(asset))

/**
 * Build the apartment's shell (every wall, floor and ceiling, so doorways look onto something) and
 * the furniture, kitchen and styling of `roomId` (all rooms when null).
 */
export function buildLite(model: SceneModel, mats: LiteMaterials, roomId: string | null): LiteScene {
  const group = new Group()
  const assets: AssetJob[] = []
  const geometries: BufferGeometry[] = []
  building = geometries
  const inRoom = (r: string) => roomId === null || r === roomId

  // Walls: a box per solid stretch, cut around doors and windows; each face takes its room's finish.
  for (const w of model.walls) {
    const [sx, sy] = w.start, [ex, ey] = w.end
    const length = Math.hypot(ex - sx, ey - sy)
    if (length < 0.01) continue
    const right = w.right?.material ? mats.forSpec(w.right.material) : mats.facade
    const left = w.left?.material ? mats.forSpec(w.left.material) : mats.facade
    // Box faces: +x, −x, +y, −y, +z (plan right of start→end), −z (plan left).
    const faces = [left, left, left, left, right, left]
    const wall = new Group()
    // On the unit page a tap on the room's own walls opens its paint colour.
    const room = model.unit?.roomId
    if (room && (w.left?.roomId === room || w.right?.roomId === room)) wall.userData.target = { kind: 'wall', wallId: w.id, front: w.left?.roomId ?? null, back: w.right?.roomId ?? null } satisfies NodeTarget
    wall.position.set(sx, 0, -sy)
    wall.rotation.y = Math.atan2(ey - sy, ex - sx)
    const piece = (x0: number, x1: number, y0: number, y1: number) => {
      if (x1 - x0 < 0.005 || y1 - y0 < 0.005) return
      const g = track(new BoxGeometry(x1 - x0, y1 - y0, w.thickness))
      g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0)
      metreUVs(g)
      wall.add(new Mesh(g, faces))
    }
    const openings = model.openings.filter((o) => o.wallId === w.id).map((o) => {
      const bottom = o.type === 'window' ? o.sill : 0
      return { x0: Math.max(0, o.offset - o.width / 2), x1: Math.min(length, o.offset + o.width / 2), y0: bottom, y1: Math.min(w.height, bottom + o.height), window: o.type === 'window' }
    }).sort((a, b) => a.x0 - b.x0)
    let x = 0
    for (const o of openings) {
      piece(x, o.x0, 0, w.height)
      piece(o.x0, o.x1, 0, o.y0)
      piece(o.x0, o.x1, o.y1, w.height)
      if (o.window) {
        const glass = track(new BoxGeometry(o.x1 - o.x0, o.y1 - o.y0, 0.01))
        glass.translate((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, 0)
        wall.add(new Mesh(glass, mats.forSlot({ id: 'glazing' }, '#dfe8ee')))
      }
      x = o.x1
    }
    piece(x, length, 0, w.height)
    group.add(wall)
  }

  // Floors and ceilings: the room's outline at floor height and at its ceiling, facing each way.
  for (const z of model.zones) {
    const shape = new Shape(z.polygon.map(([px, py]) => new Vector2(px, py)))
    const floor = track(new ShapeGeometry(shape))
    floor.rotateX(-Math.PI / 2)
    const tiled = model.unit && model.unit.roomId === z.roomId ? model.unit.floor : null
    const f = new Mesh(floor, tiled ? mats.tiled(tiled.material, tiled.tile) : mats.forSpec(z.floor.material))
    f.position.y = 0.02
    f.userData.target = { kind: 'floor', roomId: z.roomId } satisfies NodeTarget
    group.add(f)
    const ceiling = track(new ShapeGeometry(shape))
    ceiling.rotateX(-Math.PI / 2)
    ceiling.scale(1, -1, 1)
    const c = new Mesh(ceiling, mats.forSpec(z.ceiling.material))
    c.position.y = z.ceilingHeight
    if (model.unit?.roomId === z.roomId) c.userData.target = { kind: 'ceiling', roomId: z.roomId } satisfies NodeTarget
    group.add(c)
  }

  // The unit page's room: its gypsum, fittings, AC, door leaf and skirting (unit/scene-types.ts).
  if (model.unit && inRoom(model.unit.roomId)) group.add(unitObject(model.unit, model.wallHeight, mats))

  // Furniture: the recipe stands in until the product's own model arrives.
  for (const item of model.items.filter((i) => inRoom(i.roomId))) {
    const target: NodeTarget = { kind: 'item', itemId: item.id, roomId: item.roomId, slot: item.slot }
    const recipe = RECIPES[item.model.recipe as keyof typeof RECIPES]
    const mirror = item.slot === 'bath_mirror' || /mirror/i.test(item.name)
    const o = recipeObject(item.model.recipe, item.model.params, (slot) => {
      const hex = item.model.colors[slot] ?? recipe?.slots.find((s) => s.id === slot)?.color ?? '#cccccc'
      if (slot === 'panel' && item.model.recipe === 'wall_panel' && !mirror) {
        const { width = 1.2, height = 0.9, frame = 0.03 } = item.model.params
        const look = item.catalogId.split('.')[0] ?? ''
        const words = item.material.toLowerCase()
        const print = look !== 'custom' ? look : /landscape|oil|painting|seascape|classical|nile|oasis/.test(words) ? 'neo-classic' : /textile|woven|kilim|tribal/.test(words) ? 'boho' : 'tonal'
        const art = mats.art(print, width - 2 * frame, height - 2 * frame)
        if (art) return art
      }
      const def = recipe?.slots.find((s) => s.id === slot)
      return mats.forSlot(def ?? { id: slot }, hex, { mirror, material: item.material })
    })
    place(o, item.at, item.elevation, item.rot)
    o.userData.target = target
    group.add(o)
    if (item.asset) {
      let scale = assetScale(item.asset, item.dims, item)
      let turn = 0
      // A rug made from its photograph is woven to the size ordered, the long way along its place.
      const made = item.slot === 'rug' && item.asset.kind === 'library' ? item.assetBox : undefined
      if (made) {
        turn = (item.dims.w >= item.dims.d) === (made.w >= made.d) ? 0 : 90
        scale = turn ? [item.dims.d / made.w, 1, item.dims.w / made.d] : [item.dims.w / made.w, 1, item.dims.d / made.d]
      }
      // A rug lies on the floor finish, which stands 2 cm proud.
      const lift = item.slot === 'rug' ? 0.021 : 0
      assets.push({ url: modelUrl(item.asset), fallback: fallbackUrl(item.asset), standIn: o, position: [item.at[0], item.elevation + lift, -item.at[1]], rotationY: headingToRotationY(item.rot + turn), scale, target, nodeId: item.id })
    }
  }

  // Styling: shown, never a tap target.
  for (const d of (model.decor ?? []).filter((x) => inRoom(x.roomId) || x.roomId === 'outside')) {
    if (d.asset && d.dims) {
      assets.push({ url: modelUrl(d.asset), fallback: fallbackUrl(d.asset), standIn: null, position: [d.at[0], d.elevation, -d.at[1]], rotationY: headingToRotationY(d.rot), scale: assetScale(d.asset, d.dims, d), target: null, nodeId: null })
      continue
    }
    group.add(decorObject(d, mats))
  }

  // Kitchens: base and wall units as cabinets, the splashback as a panel.
  for (const f of model.fixtures.filter((x) => inRoom(x.roomId))) group.add(fixtureObject(f, mats))

  return {
    group,
    assets,
    dispose: () => { for (const g of geometries) g.dispose() },
  }
}

function decorObject(d: SceneDecor, mats: LiteMaterials): Object3D {
  const recipe = RECIPES[d.kind]
  const o = recipeObject(d.kind, d.model.params, (slot) => {
    if (d.kind === 'backplate' && slot === 'view') {
      const { plate = 0, width = 30, height = 20 } = d.model.params
      return mats.backplate(plate, width, height)
    }
    const hex = d.model.colors[slot] ?? recipe?.slots.find((s) => s.id === slot)?.color ?? '#cccccc'
    if (d.sheer && slot === 'fabric') return mats.sheer(hex)
    return mats.forSlot(recipe?.slots.find((s) => s.id === slot) ?? { id: slot }, hex)
  })
  place(o, d.at, d.elevation, d.rot)
  return o
}

function fixtureObject(f: SceneFixture, mats: LiteMaterials): Object3D {
  const front = mats.forSpec(f.fronts.material)
  const target: NodeTarget = { kind: 'fixture', roomId: f.roomId, surface: f.kind === 'backsplash' ? 'kitchen_backsplash' : 'kitchen_fronts' }
  const o = f.kind === 'backsplash'
    ? recipeObject('wall_panel', { width: f.w, depth: 0.02, height: f.h, frame: 0.005 }, () => front)
    : recipeObject('cabinet', {
      width: f.w, depth: Math.max(0.3, f.d), height: Math.max(0.4, f.h),
      plinth: f.kind === 'kitchen_base' ? 0.1 : 0.02, top: f.kind === 'kitchen_base' ? 0.03 : 0.01, doors: Math.max(1, Math.min(6, Math.round(f.w / 0.6))),
    }, (slot) => slot === 'top' && f.top ? mats.forSpec(f.top.material) : slot === 'plinth' ? mats.forSpec({ color: '#3b3833', roughness: 0.6 } as never) : front)
  place(o, f.at, f.elevation, f.rot)
  o.userData.target = target
  return o
}

/** A box of the given size whose base sits at `y`, centred on plan (x, y-north), turned to `heading`. */
function box(w: number, h: number, d: number, at: [number, number], y: number, heading: number, mat: Material): Mesh {
  const g = track(new BoxGeometry(w, h, d))
  g.translate(0, h / 2, 0)
  const m = new Mesh(g, mat)
  place(m, at, y, heading)
  return m
}

/**
 * What the unit page prices that the shell doesn't show: the gypsum ceiling (a flat board, or a drop
 * band with a warm cove, or two steps), the spots, the split units, the bedroom door and the skirting.
 */
function unitObject(u: UnitDress, wallHeight: number, mats: LiteMaterials): Group {
  const g = new Group()
  const { x, y, w, h } = u.box
  const gypsum = mats.forSpec({ color: '#f3f1ec', roughness: 0.9, metalness: 0 })
  const ceilingTarget: NodeTarget = { kind: 'ceiling', roomId: u.roomId }
  // A band `width` wide all round, `inset` from the walls, its underside at `bottom`, up to the slab.
  const band = (inset: number, width: number, bottom: number) => {
    const th = wallHeight - 0.01 - bottom
    const x0 = x + inset, x1 = x + w - inset, y0 = y + inset, y1 = y + h - inset
    const parts: [number, number, number, number][] = [
      [x0, y0, x1 - x0, width], [x0, y1 - width, x1 - x0, width],
      [x0, y0 + width, width, y1 - y0 - 2 * width], [x1 - width, y0 + width, width, y1 - y0 - 2 * width],
    ]
    for (const [px, py, pw, pd] of parts) {
      if (pw <= 0.01 || pd <= 0.01) continue
      const m = box(pw, th, pd, [px + pw / 2, py + pd / 2], bottom, 0, gypsum)
      m.userData.target = ceilingTarget
      g.add(m)
    }
    // The cove: a warm line of light along the band's inner edge.
    const glow = mats.glow('#ffd9a0')
    const ix0 = x0 + width, ix1 = x1 - width, iy0 = y0 + width, iy1 = y1 - width
    if (ix1 - ix0 > 0.1 && iy1 - iy0 > 0.1) {
      g.add(box(ix1 - ix0, 0.015, 0.015, [(ix0 + ix1) / 2, iy0 + 0.01], bottom + 0.02, 0, glow))
      g.add(box(ix1 - ix0, 0.015, 0.015, [(ix0 + ix1) / 2, iy1 - 0.01], bottom + 0.02, 0, glow))
      g.add(box(0.015, 0.015, iy1 - iy0, [ix0 + 0.01, (iy0 + iy1) / 2], bottom + 0.02, 0, glow))
      g.add(box(0.015, 0.015, iy1 - iy0, [ix1 - 0.01, (iy0 + iy1) / 2], bottom + 0.02, 0, glow))
    }
  }
  if (u.ceiling === 'cove') band(0, Math.min(0.6, w / 4, h / 4), wallHeight - 0.3)
  if (u.ceiling === 'stepped') {
    const a = Math.min(0.5, w / 5, h / 5)
    band(0, a, wallHeight - 0.35)
    band(a, Math.min(0.35, w / 6, h / 6), wallHeight - 0.22)
  }
  // Spots: white downlights, or black frames holding one or two lamps.
  const below = u.ceiling === 'slab' ? wallHeight : u.ceilingHeight
  const frame = mats.forSpec({ color: '#1d1d1d', roughness: 0.5, metalness: 0.2 })
  for (const s of u.spots) {
    if (s.style === 'down') g.add(box(0.15, 0.012, 0.15, s.at, below - 0.012, 0, mats.glow('#fff4e2')))
    else {
      const n = s.style === 'frame2' ? 2 : 1
      g.add(box(0.11 * n + 0.02, 0.03, 0.12, s.at, below - 0.03, 0, frame))
      for (let i = 0; i < n; i++) g.add(box(0.07, 0.005, 0.07, [s.at[0] + (i - (n - 1) / 2) * 0.11, s.at[1]], below - 0.035, 0, mats.glow('#fff1d6')))
    }
  }
  // Split units: the indoor head, high on the wall.
  for (const a of u.ac) g.add(box(a.w, 0.29, 0.21, a.at, 2.2, a.rot, mats.forSpec({ color: '#f4f4f2', roughness: 0.35, metalness: 0 })))
  // The bedroom door, closed in its opening.
  if (u.door) {
    const d = u.door
    const leaf = box(d.w, d.h, 0.04, d.at, 0, d.rot, mats.forSpec({ color: d.color, roughness: 0.5, metalness: 0 }))
    leaf.userData.target = { kind: 'door' } satisfies NodeTarget
    g.add(leaf)
  }
  // Skirting: 10 cm of the floor tile along the walls.
  const skirt = mats.forSpec(u.floor.material)
  for (const r of u.skirting) {
    const len = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1])
    const horizontal = Math.abs(r.b[1] - r.a[1]) < 0.001
    g.add(box(len, 0.1, 0.012, [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2], 0.02, horizontal ? 0 : 90, skirt))
  }
  return g
}
