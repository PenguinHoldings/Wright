/**
 * The Mutator (Stage 2) — dispatches typed tool calls from the Resolver into deterministic
 * edits of the Scene IR. No model in this loop, no regeneration: just state + a typed edit,
 * so nothing drifts (main.tex §3.2). Spatial references resolve through the waypoint index.
 */
import type { AnnotationNode, ItemNode, LightingPreset, Material, Scene, Vec2 } from './types'
import { ANNOTATION_META, isAnnotationKind } from './construction'
import { useScene } from './store'
import { useCameraRig, type FocusBox } from '../render3d/camera-rig'
import { useSceneHistory } from './history'
import { buildWaypoints, resolveWall, resolveRegion, resolveAnchor, queryRegion, type WallRelation } from './waypoints'
import { makeOpening, openingFits, clampOpeningPosition, openingsOnWall } from './openings'
import { kitchenItemsFromRun, pointInPolygon } from './kitchen-layout'
import { isOutdoorZone, DEFAULT_GARDEN_FLOOR } from './outdoor'
import { isCabinetItem } from './kitchen-assets'
import { resolveAgainst, resolveAt, type Alignment, type AtSpec } from './placement'
import { findFreePosition, zoneForPoint, isNonBlocking } from './collision'
import { sceneObstacles } from './obstacles'
import { getMeasuredFootprint } from './asset-metrics'
import { spatialReport } from './spatial-report'
import { relativePose, type Relation } from './relative-placement'
import { resolveItemRef, type RefContext } from './item-ref'
import { useUndoStack } from './undo-stack'
import { getAsset } from './asset-catalog'
import { useStyleProfile } from '../refs/profile-bridge'
import { useEditMemory, type EditActor, type EditBody } from './edit-memory'
import { useSelection } from './selection'
import { describeScene } from './describe'
import { scaleObject } from './scale'
import { furnishRoom, regionWalls, type GroupSpec } from './schemes'
import { designServices } from './services'
import { zoneFloorArea } from '../sourcing/quantities'
import { useShopDrawer } from '../sourcing/shop-drawer-store'

export interface ToolCall {
  name: string
  arguments: Record<string, unknown>
}

export interface DispatchResult {
  tool: string
  ok: boolean
  detail?: string
  error?: string
  renderViewWaypoint?: string | null
  /** Set by peek_room — the room whose picture is being fetched. */
  lookedAtZone?: string
}

const LIGHTING: LightingPreset[] = ['golden_hour', 'midday', 'evening', 'soft_diffuse']

/** A scene target the camera can be pointed at. Only `ask_user` does this — edits never move
 *  the camera (see the note at the end of `dispatch`). */
type FocusRef = { kind: 'item' | 'wall' | 'zone'; id: string }

/** World-space AABB (three coords: scene [x, y] → world [x, up, -y]) for a focus target,
 *  read from the live scene. */
function editFocusBox(scene: Scene, ref: FocusRef): FocusBox | null {
  if (ref.kind === 'item') {
    const it = scene.items.find((i) => i.id === ref.id)
    if (!it) return null
    const [x, y] = it.position
    const r = Math.max(it.dimensions.width, it.dimensions.depth, 0.4) / 2
    return { min: [x - r, 0, -y - r], max: [x + r, Math.max(it.dimensions.height, 0.4), -y + r] }
  }
  if (ref.kind === 'wall') {
    const w = scene.walls.find((n) => n.id === ref.id)
    if (!w) return null
    const pad = 0.15
    const xs = [w.start[0], w.end[0]]
    const zs = [-w.start[1], -w.end[1]]
    return { min: [Math.min(...xs) - pad, 0, Math.min(...zs) - pad], max: [Math.max(...xs) + pad, w.height, Math.max(...zs) + pad] }
  }
  const z = scene.zones.find((n) => n.id === ref.id)
  if (!z) return null
  const xs = z.polygon.map((p) => p[0])
  const zs = z.polygon.map((p) => -p[1])
  return { min: [Math.min(...xs), 0, Math.min(...zs)], max: [Math.max(...xs), 0.05, Math.max(...zs)] }
}

/** Glide the camera to frame a waypoint or item id — used by ask_user's `target` (W3) so the
 *  question is asked about something the user is looking at. Hard focus (always moves). */
export function focusOnWaypoint(target: string): void {
  const scene = useScene.getState().scene
  const reg = buildWaypoints(scene)
  let ref: FocusRef | null = null
  if (target.startsWith('wall:')) {
    const id = resolveWall(reg, { name: target })
    if (id) ref = { kind: 'wall', id }
  } else if (target.startsWith('region:')) {
    const id = resolveRegion(reg, target)
    if (id) ref = { kind: 'zone', id }
  } else if (scene.items.some((i) => i.id === target)) {
    ref = { kind: 'item', id: target }
  }
  if (!ref) return
  const box = editFocusBox(scene, ref)
  if (box) useCameraRig.getState().requestFocus({ box })
}


/** Where a `face` argument points: a waypoint, or another item. Returns scene [x, y]. */
function facePoint(ref: string, reg: ReturnType<typeof buildWaypoints>, ctx: RefContext): Vec2 | null {
  const scene = ctx.scene
  if (!scene) return null
  if (ref.startsWith('region:')) {
    const zoneId = resolveRegion(reg, ref)
    const z = scene.zones.find((n) => n.id === zoneId)
    if (!z) return null
    const xs = z.polygon.map((p) => p[0]), ys = z.polygon.map((p) => p[1])
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
  }
  if (ref.startsWith('wall:')) {
    const id = resolveWall(reg, { name: ref })
    const w = scene.walls.find((n) => n.id === id)
    return w ? [(w.start[0] + w.end[0]) / 2, (w.start[1] + w.end[1]) / 2] : null
  }
  const anchor = resolveAnchor(reg, ref)
  if (anchor) return anchor.position
  const item = resolveItemRef(scene.items, ref, ctx)
  return item ? item.position : null
}

/** Apply tool calls in order. `onRender` fires when a render_view tool is dispatched.
 *  `actor` says who drove them: the agent (chat) or the user (canvas gizmo). Both paths run
 *  through here, so the edit log needs telling apart -- see EditActor. */
export function dispatch(
  calls: ToolCall[],
  onRender?: (viewWaypoint?: string | null) => void,
  actor: EditActor = 'agent',
  onLook?: (zoneId: string, zoneName: string) => void,
): DispatchResult[] {
  // Every edit recorded in this dispatch is attributed to the caller.
  const rec = (e: EditBody) => useEditMemory.getState().record(e, actor)
  const reg = buildWaypoints(useScene.getState().scene)
  const s = useScene.getState()
  const results: DispatchResult[] = []

  // Context for reference resolution — lets item_ref resolve by region containment
  // ("the sofa in the kitchen"), proximity ("the chair near the hearth"), ordinal, and
  // canvas selection ("this one"). Rebuilt per dispatch off the live scene.
  const sel = useSelection.getState().selection
  const refCtx = (): RefContext => ({
    scene: useScene.getState().scene,
    registry: reg,
    selectionItemId: sel?.kind === 'item' ? sel.id : null,
  })

  // Resolve the wall an opening tool targets: either a named waypoint (`wall_waypoint`) or a
  // relation (`relation` + `relative_to`), the same two forms set_wall_material accepts.
  const resolveWallArg = (a: Record<string, unknown>): string | null => {
    const relation = a.relation ? (String(a.relation) as WallRelation) : undefined
    const relativeTo = a.relative_to ? String(a.relative_to) : undefined
    return resolveWall(reg, relation && relativeTo ? { relation, relativeTo } : { name: String(a.wall_waypoint) })
  }
  const wallLabel = (a: Record<string, unknown>): string =>
    a.relation && a.relative_to ? `${a.relation} ${a.relative_to}` : String(a.wall_waypoint ?? 'wall')

  for (const call of calls) {
    const a = call.arguments ?? {}
    try {
      switch (call.name) {
        case 'set_wall_material': {
          const relation = a.relation ? (String(a.relation) as WallRelation) : undefined
          const relativeTo = a.relative_to ? String(a.relative_to) : undefined
          const ref = relation && relativeTo ? { relation, relativeTo } : { name: String(a.wall_waypoint) }
          const wallId = resolveWall(reg, ref)
          const label = relation ? `${relation} ${relativeTo}` : String(a.wall_waypoint)
          if (!wallId) { results.push({ tool: call.name, ok: false, error: `could not resolve wall: ${label}` }); break }
          const mat = a.material_spec as Material
          s.setWallMaterial(wallId, mat)
          rec({ kind: 'wall_material', wall: wallId, material: mat?.name })
          results.push({ tool: call.name, ok: true, detail: `${label} → ${mat?.name}` })
          break
        }
        case 'set_floor_material': {
          const zoneId = resolveRegion(reg, String(a.zone_waypoint))
          if (!zoneId) { results.push({ tool: call.name, ok: false, error: `unknown region waypoint: ${a.zone_waypoint}` }); break }
          const mat = a.material_spec as Material
          s.setZoneFloor(zoneId, mat)
          rec({ kind: 'floor_material', region: String(a.zone_waypoint), material: mat?.name })
          results.push({ tool: call.name, ok: true, detail: `${a.zone_waypoint} → ${mat?.name}` })
          break
        }
        case 'set_room_type': {
          const zoneId = resolveRegion(reg, String(a.zone_waypoint))
          if (!zoneId) { results.push({ tool: call.name, ok: false, error: `unknown region waypoint: ${a.zone_waypoint}` }); break }
          const type = String(a.type || '').toLowerCase()
          s.setZoneCategory(zoneId, type)
          // Turning a room into a garden should also lay a ground (grass) if it still has an
          // interior floor, so it reads as open-air immediately — the ceiling drops and the sky
          // shows from the zone's category alone.
          if (isOutdoorZone({ category: type })) {
            const z = useScene.getState().scene.zones.find((zz) => zz.id === zoneId)
            if (z && !/grass|lawn|paving|deck|gravel|patio|flagstone/.test(z.floorMaterial.name.toLowerCase())) {
              s.setZoneFloor(zoneId, { ...DEFAULT_GARDEN_FLOOR })
            }
          }
          results.push({ tool: call.name, ok: true, detail: `${a.zone_waypoint} → ${type}` })
          break
        }
        case 'add_opening': {
          const wallId = resolveWallArg(a)
          if (!wallId) { results.push({ tool: call.name, ok: false, error: `could not resolve wall: ${wallLabel(a)}` }); break }
          const wall = useScene.getState().scene.walls.find((w) => w.id === wallId)!
          const type = a.type === 'door' ? 'door' : 'window'
          const opening = makeOpening(type, wall, useScene.getState().scene.openings, {
            width: typeof a.width === 'number' ? a.width : undefined,
            height: typeof a.height === 'number' ? a.height : undefined,
            sill: typeof a.sill === 'number' ? a.sill : undefined,
            position: typeof a.position === 'number' ? a.position : undefined,
          })
          if (!opening) { results.push({ tool: call.name, ok: false, error: `no room on ${wallLabel(a)} for a ${type} that size — try a smaller width or a different wall` }); break }
          s.addOpening(opening)
          results.push({ tool: call.name, ok: true, detail: `added ${type} on ${wallLabel(a)}` })
          break
        }
        case 'move_opening':
        case 'resize_opening':
        case 'remove_opening': {
          const wallId = resolveWallArg(a)
          if (!wallId) { results.push({ tool: call.name, ok: false, error: `could not resolve wall: ${wallLabel(a)}` }); break }
          const scene = useScene.getState().scene
          const wall = scene.walls.find((w) => w.id === wallId)!
          const type = a.opening_type === 'door' || a.opening_type === 'window' ? a.opening_type : undefined
          const list = openingsOnWall(scene.openings, wallId, type)
          const idx = typeof a.index === 'number' ? a.index : 0
          const target = list[idx]
          if (!target) { results.push({ tool: call.name, ok: false, error: `no ${type ?? 'opening'} #${idx} on ${wallLabel(a)}` }); break }

          if (call.name === 'remove_opening') {
            s.removeOpening(target.id)
            results.push({ tool: call.name, ok: true, detail: `removed ${target.type} on ${wallLabel(a)}` })
            break
          }
          if (call.name === 'move_opening') {
            const pos = clampOpeningPosition(wall, target.width, typeof a.position === 'number' ? a.position : target.position)
            if (!openingFits(wall, scene.openings, { position: pos, width: target.width }, target.id)) {
              results.push({ tool: call.name, ok: false, error: `can't move the ${target.type} there — it would hit another opening or the wall end` }); break
            }
            s.updateOpening(target.id, { position: pos })
            results.push({ tool: call.name, ok: true, detail: `moved ${target.type} on ${wallLabel(a)}` })
            break
          }
          // resize_opening
          const width = typeof a.width === 'number' ? a.width : target.width
          const patch: Partial<typeof target> = { width }
          if (typeof a.height === 'number') patch.height = a.height
          if (target.type === 'window' && typeof a.sill === 'number') patch.sill = a.sill
          const pos = clampOpeningPosition(wall, width, target.position)
          patch.position = pos
          if (!openingFits(wall, scene.openings, { position: pos, width }, target.id)) {
            results.push({ tool: call.name, ok: false, error: `can't resize the ${target.type} to ${width.toFixed(2)} m there — not enough clear wall` }); break
          }
          s.updateOpening(target.id, patch)
          results.push({ tool: call.name, ok: true, detail: `resized ${target.type} on ${wallLabel(a)}` })
          break
        }
        case 'layout_kitchen': {
          const zoneId = resolveRegion(reg, String(a.zone_waypoint))
          const zone = zoneId ? useScene.getState().scene.zones.find((z) => z.id === zoneId) : undefined
          if (!zone) { results.push({ tool: call.name, ok: false, error: `unknown kitchen region: ${a.zone_waypoint}` }); break }
          const items = kitchenItemsFromRun(zone, useScene.getState().scene.walls, useScene.getState().scene.openings)
          if (!items.length) { results.push({ tool: call.name, ok: false, error: `no wall in ${zone.name} has a long enough clear run for cabinets` }); break }
          // Re-layout: drop any cabinet items already inside this zone, then place the fresh run.
          const existing = useScene.getState().scene.items.filter((it) => isCabinetItem(it.assetKey) && pointInPolygon(it.position, zone.polygon))
          if (existing.length) s.removeItems(existing.map((it) => it.id))
          for (const it of items) s.addItem(it)
          results.push({ tool: call.name, ok: true, detail: `laid out ${items.length} cabinet units in ${zone.name}` })
          break
        }
        case 'place_object': {
          // A SET IS ONE CALL. `count` without `index` means the whole set — six chairs at a
          // table is one call, not six. A live run asked for six and got one, because the model
          // sent count:6 and reasonably expected six chairs; making it issue six near-identical
          // calls to say one thing was our mistake, not the model's. Expanding here rather than
          // deeper down means the whole set still goes through collision, undo and reporting
          // exactly as individual placements do.
          const setAt = a.at && typeof a.at === 'object' ? (a.at as Record<string, unknown>) : null
          const setN = setAt && typeof setAt.count === 'number' ? Math.floor(setAt.count) : 0
          if (setAt && typeof setAt.of === 'string' && setN > 1 && setAt.index == null) {
            const expanded = Array.from({ length: Math.min(setN, 12) }, (_, i) => ({
              name: 'place_object',
              arguments: { ...a, at: { ...setAt, index: i } },
            }))
            const sub = dispatch(expanded as ToolCall[])
            const okN = sub.filter((r) => r.ok).length
            results.push(okN === 0
              ? { tool: call.name, ok: false, error: sub[0]?.error ?? `could not place ${setN} × ${a.asset_key}` }
              : {
                  tool: call.name, ok: true,
                  detail: `${okN} × ${getAsset(String(a.asset_key))?.name ?? a.asset_key} ${setAt.relation} ${String(setAt.of)}`
                    + (okN < setN ? ` (${setN - okN} would not fit)` : ''),
                })
            break
          }
          const asset = getAsset(String(a.asset_key))
          // An asset key outside the catalog cannot render. Falling back to a 1x1x1 box used
          // to report ok:true and leave an invisible phantom in the scene -- so the model was
          // told a hallucinated key had worked, and never got the failure feedback that would
          // let it pick a real one.
          if (!asset) {
            results.push({
              tool: call.name, ok: false,
              error: `no asset '${a.asset_key}' in the catalog -- pick a key from the ASSET CATALOG`,
            })
            break
          }
          const dims = asset.dimensions

          // Resolve the pose. Preferred: the unified `at:` waypoint arg. Legacy (still
          // supported): `against` (surface) or `anchor_waypoint`.
          let position: Vec2 | null = null
          let rotation: number | null = null
          let elevation = 0
          /** For a relational placement, the piece it was placed against. */
          let relAnchorId: string | null = null
          let placementLabel = ''
          let wallPlacement = false

          // Raw plan coordinates, as an ALTERNATIVE to a waypoint — not a replacement for one.
          // Waypoints stay the default and keep their clamping and wall-flush behaviour; this
          // path exists because every design so far was composed by the scheme compiler, so
          // whether a model can arrange a room better itself has never actually been testable.
          // The model already has the frame: CURRENT SCENE carries each room's polygon and
          // every item's position.
          const atObj = a.at && typeof a.at === 'object' ? (a.at as Record<string, unknown>) : null
          const rawX = atObj && typeof atObj.x === 'number' ? atObj.x : null
          const rawY = atObj && typeof atObj.y === 'number' ? atObj.y : null

          // RELATIVE TO ANOTHER PIECE — checked first, because it is the one that expresses
          // what a designer actually means ("chairs around the table") and the one the model
          // cannot compute reliably by hand.
          const relOf = atObj && typeof atObj.of === 'string' ? String(atObj.of) : null
          const relKind = atObj && typeof atObj.relation === 'string' ? String(atObj.relation) : null
          if (relOf && relKind && ['facing', 'beside', 'behind', 'under', 'around', 'on'].includes(relKind)) {
            const anchorItem = resolveItemRef(useScene.getState().scene.items, relOf, refCtx())
            if (!anchorItem) { results.push({ tool: call.name, ok: false, error: `no item matches "${relOf}" to place relative to` }); break }
            const anchorFp = getMeasuredFootprint(anchorItem.assetKey) ?? anchorItem.dimensions
            const pose = relativePose(anchorItem, anchorFp, { width: dims.width, depth: dims.depth }, {
              relation: relKind as Relation,
              // The general form, reachable directly: a bearing in the anchor's frame, or a
              // raw local offset, for the arrangements no shorthand names.
              bearing: typeof atObj?.bearing === 'number' ? (atObj.bearing as number) : undefined,
              offset: Array.isArray(atObj?.offset) && (atObj.offset as unknown[]).length === 2
                ? [Number((atObj.offset as unknown[])[0]), Number((atObj.offset as unknown[])[1])] as Vec2
                : undefined,
              gap: typeof atObj?.gap === 'number' ? (atObj.gap as number) : undefined,
              side: atObj?.side === 'left' ? 'left' : atObj?.side === 'right' ? 'right' : undefined,
              index: typeof atObj?.index === 'number' ? (atObj.index as number) : undefined,
              count: typeof atObj?.count === 'number' ? (atObj.count as number) : undefined,
            })
            // A piece cannot stand on something smaller than itself — the one check that keeps
            // `on` honest instead of quietly hanging a table over the edge of a stool.
            const myFp = getMeasuredFootprint(String(a.asset_key)) ?? { width: dims.width, depth: dims.depth }
            if (relKind === 'on' && (myFp.width > anchorFp.width + 0.02 || myFp.depth > anchorFp.depth + 0.02)) {
              results.push({ tool: call.name, ok: false, error: `${a.asset_key} (${myFp.width.toFixed(2)}×${myFp.depth.toFixed(2)} m) is bigger than the top of ${anchorItem.assetKey} (${anchorFp.width.toFixed(2)}×${anchorFp.depth.toFixed(2)} m) — it cannot sit on it.` })
              break
            }
            position = pose.position
            rotation = pose.rotation
            elevation = pose.elevation
            relAnchorId = anchorItem.id
            placementLabel = relKind === 'on'
              ? `on ${getAsset(anchorItem.assetKey)?.name?.split(',')[0] ?? anchorItem.assetKey}`
              : `${relKind} ${getAsset(anchorItem.assetKey)?.name?.split(',')[0] ?? anchorItem.assetKey}`
          } else if (rawX != null && rawY != null) {
            position = [rawX, rawY]
            rotation = typeof a.orientation === 'number' ? a.orientation
              : typeof atObj?.rotation === 'number' ? (atObj.rotation as number)
              : 0
            placementLabel = `at ${rawX.toFixed(2)}, ${rawY.toFixed(2)}`
          } else if (a.at != null) {
            const r = resolveAt(reg, { width: dims.width, depth: dims.depth }, a.at as string | AtSpec)
            if ('error' in r) { results.push({ tool: call.name, ok: false, error: r.error }); break }
            position = r.pose.position
            rotation = r.pose.rotation
            placementLabel = r.label
            wallPlacement = r.label.startsWith('against')
          } else if (typeof a.against === 'string') {
            const pose = resolveAgainst(reg, { width: dims.width, depth: dims.depth }, {
              against: String(a.against),
              align: (a.align as Alignment | undefined) ?? 'center',
              clearance: typeof a.clearance === 'number' ? a.clearance : undefined,
            })
            if (pose) {
              position = pose.position
              rotation = pose.rotation
              const alignLabel = a.align != null ? String(a.align) : 'center'
              placementLabel = `against ${a.against} (${alignLabel})`
              wallPlacement = true
            } else {
              results.push({ tool: call.name, ok: false, error: `cannot place against ${a.against} (asset wider than wall, or unknown surface)` })
              break
            }
          } else if (typeof a.anchor_waypoint === 'string') {
            const anchor = resolveAnchor(reg, String(a.anchor_waypoint))
            if (!anchor) { results.push({ tool: call.name, ok: false, error: `unknown anchor: ${a.anchor_waypoint}` }); break }
            position = anchor.position
            rotation = anchor.rotation
            placementLabel = `@ ${a.anchor_waypoint}`
          } else {
            results.push({ tool: call.name, ok: false, error: 'place_object needs `at` (a waypoint), or legacy `against` / `anchor_waypoint`' })
            break
          }

          // Nudge off any item already in the scene so placements don't stack. Slide ALONG
          // the wall for wall-hugging pieces (perpendicular to facing), else along the facing
          // direction. Reads live store items so a batch of placements avoids itself.
          const finalRotation = typeof a.orientation === 'number' ? a.orientation : rotation!
          const facing: Vec2 = [Math.sin((finalRotation * Math.PI) / 180), Math.cos((finalRotation * Math.PI) / 180)]
          const slideDir: Vec2 = wallPlacement ? [facing[1], -facing[0]] : facing
          // Prefer the GLB's measured footprint (real rendered size) over the catalog hint;
          // falls back to catalog dims for an asset not yet rendered this session.
          const measured = getMeasuredFootprint(String(a.asset_key))
          const footprint = { width: measured?.width ?? dims.width, depth: measured?.depth ?? dims.depth }
          // Collision is only meaningful between pieces at the same height. Filtering by level
          // is what lets a lamp stand on a console without the console shoving it aside — and
          // it needed no special case for stacking, only the admission that the floor is one
          // level among several.
          const liveItems = useScene.getState().scene.items.filter(
            (it) => Math.abs((it.elevation ?? 0) - (elevation ?? 0)) < 0.05,
          )
          const found = findFreePosition(
            liveItems,
            position!,
            footprint,
            finalRotation,
            slideDir,
            {
              // Walls and doorways bound the FLOOR. A piece on a surface is already bounded by
              // that surface, so re-applying them would push it off the edge.
              zone: elevation ? undefined : zoneForPoint(s.scene.zones, position!),
              obstacles: elevation ? [] : sceneObstacles(s.scene, dims.height),
              // The ANCHOR of a relational placement is not an obstacle — it is the thing the
              // position was measured from, with its clearance already in the gap. Treating it
              // as something to avoid pushed every chair a further 0.25 m off the table, so a
              // set of six read as pulled out and abandoned rather than tucked in; and it
              // shoved a rug placed `under` a sofa out from under it. Everything ELSE in the
              // room still blocks normally.
              ignoreId: relAnchorId ?? undefined,
              selfNonBlocking: isNonBlocking(String(a.asset_key)),
            },
          )
          // No clear spot ANYWHERE near the target → refuse, and tell the model what blocked
          // it so the agentic loop can pick a different wall/region instead of stacking.
          if (!found.ok) {
            results.push({
              tool: call.name, ok: false,
              error: `no clear floor space for ${a.asset_key} (${footprint.width.toFixed(1)}×${footprint.depth.toFixed(1)} m) near the requested spot — blocked by ${found.blockedBy}. Pick a different wall or region, or remove something first.`,
            })
            break
          }
          position = found.position

          const item: ItemNode = {
            id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'item',
            assetKey: String(a.asset_key),
            position: position!,
            rotation: finalRotation,
            ...(elevation ? { elevation } : {}),
            dimensions: dims,
            placedBy: 'wright_ai',
          }
          s.addItem(item)
          rec({
            kind: 'place_object',
            itemId: item.id,
            assetKey: String(a.asset_key),
            category: asset?.category ?? '',
            where: placementLabel,
          })
          // Report the CONSEQUENCES, not the intent. "against wall:back" is what was asked for;
          // the model needs to know it ended up 0.4 m off after the collision nudge, next to the
          // rug, facing a blank wall.
          results.push({
            tool: call.name, ok: true,
            detail: `${asset?.name ?? a.asset_key} ${placementLabel} — ${spatialReport(useScene.getState().scene, item)}`,
          })
          break
        }
        case 'move_object': {
          const ref = String(a.item_ref ?? a.item_id ?? '').trim()
          const moving = resolveItemRef(s.scene.items, ref, refCtx())
          if (!moving) { results.push({ tool: call.name, ok: false, error: `no item matches "${ref}"` }); break }
          const movingFp = getMeasuredFootprint(moving.assetKey) ?? moving.dimensions

          // Preferred: `at:` waypoint. Legacy: `target_waypoint` (an anchor).
          let pose: { position: Vec2; rotation: number } | null = null
          let label = ''
          let moveError = 'could not resolve destination for move'
          // Coordinates and nudges, at parity with place_object. Without these the only way to
          // shift a piece 20 cm off a wall was to re-resolve it against some waypoint that
          // happened to sit where you wanted, which is not a thing a designer can express.
          const mAt = a.at && typeof a.at === 'object' ? (a.at as Record<string, unknown>) : null
          const mx = mAt && typeof mAt.x === 'number' ? mAt.x : null
          const my = mAt && typeof mAt.y === 'number' ? mAt.y : null
          const by = Array.isArray(a.by) && a.by.length === 2 && a.by.every((n) => typeof n === 'number')
            ? (a.by as [number, number]) : null

          if (mx != null && my != null) {
            pose = { position: [mx, my], rotation: typeof mAt?.rotation === 'number' ? (mAt.rotation as number) : moving.rotation }
            label = `to ${mx.toFixed(2)}, ${my.toFixed(2)}`
          } else if (by) {
            pose = { position: [moving.position[0] + by[0], moving.position[1] + by[1]], rotation: moving.rotation }
            label = `by ${by[0] >= 0 ? '+' : ''}${by[0]}, ${by[1] >= 0 ? '+' : ''}${by[1]} m`
          } else if (a.at != null) {
            const r = resolveAt(reg, { width: movingFp.width, depth: movingFp.depth }, a.at as string | AtSpec)
            if ('error' in r) moveError = r.error
            else { pose = r.pose; label = r.label }
          } else if (a.target_waypoint != null) {
            const anchor = resolveAnchor(reg, String(a.target_waypoint))
            if (anchor) { pose = { position: anchor.position, rotation: anchor.rotation }; label = String(a.target_waypoint) }
          }
          if (!pose) { results.push({ tool: call.name, ok: false, error: moveError }); break }

          const facing: Vec2 = [Math.sin((pose.rotation * Math.PI) / 180), Math.cos((pose.rotation * Math.PI) / 180)]
          const slideDir: Vec2 = label.startsWith('against') ? [facing[1], -facing[0]] : facing
          const destFound = findFreePosition(s.scene.items, pose.position, { width: movingFp.width, depth: movingFp.depth }, pose.rotation, slideDir, { ignoreId: moving.id, zone: zoneForPoint(s.scene.zones, pose.position), obstacles: sceneObstacles(s.scene, moving.dimensions.height) })
          if (!destFound.ok) {
            results.push({ tool: call.name, ok: false, error: `no clear floor space at ${label} — blocked by ${destFound.blockedBy}. Pick a different destination.` })
            break
          }
          s.moveItem(moving.id, destFound.position, pose.rotation)
          rec({ kind: 'move_object', itemId: moving.id, target: label })
          {
            const after = useScene.getState().scene
            const moved = after.items.find((i) => i.id === moving.id)
            results.push({
              tool: call.name, ok: true,
              detail: `${moving.assetKey} → ${label}${moved ? ` — ${spatialReport(after, moved)}` : ''}`,
            })
          }
          break
        }
        case 'rotate_object': {
          const ref = String(a.item_ref ?? a.item_id ?? a.target ?? '').trim()
          const target = resolveItemRef(useScene.getState().scene.items, ref, refCtx())
          if (!target) { results.push({ tool: call.name, ok: false, error: `no item matches "${ref}"` }); break }

          // Three ways to say it. `face` is the one that matters in practice: an armchair with
          // its back to the sofa is the commonest thing to fix, and working out the heading
          // from two positions is exactly the arithmetic a model should not be doing.
          let delta: number
          let how: string
          if (typeof a.face === 'string' && a.face.trim()) {
            const to = facePoint(String(a.face), reg, refCtx())
            if (!to) { results.push({ tool: call.name, ok: false, error: `cannot find "${a.face}" to face` }); break }
            // Scene axes: 0° faces +y (north), 90° faces +x (east).
            const want = (Math.atan2(to[0] - target.position[0], to[1] - target.position[1]) * 180) / Math.PI
            delta = want - target.rotation
            how = `to face ${a.face}`
          } else if (typeof a.to_degrees === 'number') {
            delta = a.to_degrees - target.rotation
            how = `to ${a.to_degrees}°`
          } else {
            delta = typeof a.degrees === 'number' ? a.degrees : 90
            how = `${delta >= 0 ? '+' : ''}${delta}°`
          }
          delta = ((delta % 360) + 540) % 360 - 180      // shortest way round
          s.rotateItem(target.id, delta)
          rec({ kind: 'rotate_object', itemId: target.id, assetKey: target.assetKey, degrees: Math.round(delta) })
          results.push({ tool: call.name, ok: true, detail: `${target.assetKey} ${how}` })
          break
        }
        case 'move_group': {
          // Composition-level edit. Moving a sofa alone orphans the rug and table that were
          // arranged around it; this keeps the relationship and shifts the whole thing.
          const refs = Array.isArray(a.item_refs) ? (a.item_refs as unknown[]).map(String) : []
          const by = Array.isArray(a.by) && a.by.length === 2 ? (a.by as [number, number]) : null
          if (!refs.length || !by) { results.push({ tool: call.name, ok: false, error: 'move_group needs item_refs and by=[dx,dy]' }); break }
          const targets = refs
            .map((r) => resolveItemRef(useScene.getState().scene.items, r, refCtx()))
            .filter((x): x is ItemNode => !!x)
          if (!targets.length) { results.push({ tool: call.name, ok: false, error: `none of ${refs.join(', ')} matched an item` }); break }
          for (const t of targets) {
            const next: Vec2 = [t.position[0] + by[0], t.position[1] + by[1]]
            s.moveItem(t.id, next, t.rotation)
            rec({ kind: 'move_object', itemId: t.id, target: `${next[0].toFixed(2)},${next[1].toFixed(2)}` })
          }
          results.push({
            tool: call.name, ok: true,
            detail: `moved ${targets.length} pieces by ${by[0] >= 0 ? '+' : ''}${by[0]}, ${by[1] >= 0 ? '+' : ''}${by[1]} m`,
          })
          break
        }
        case 'measure': {
          const scene = useScene.getState().scene
          const at = (ref: string): { p: Vec2; r: number; label: string } | null => {
            const pt = facePoint(ref, reg, refCtx())
            if (!pt) return null
            const item = resolveItemRef(scene.items, ref, refCtx())
            const f = item ? (getMeasuredFootprint(item.assetKey) ?? item.dimensions) : null
            return { p: pt, r: f ? Math.max(f.width, f.depth) / 2 : 0, label: ref }
          }
          const A = at(String(a.from ?? '')), B = at(String(a.to ?? ''))
          if (!A || !B) { results.push({ tool: call.name, ok: false, error: `cannot locate ${!A ? a.from : a.to}` }); break }
          const centres = Math.hypot(A.p[0] - B.p[0], A.p[1] - B.p[1])
          const gap = centres - A.r - B.r
          results.push({
            tool: call.name, ok: true,
            // The gap is the number that answers the real question — whether a person fits
            // through. 0.6 m is a squeeze, 0.9 m is a walkway.
            detail: `${A.label} → ${B.label}: ${centres.toFixed(2)} m centre to centre, ${gap.toFixed(2)} m clear${gap < 0 ? ' (OVERLAPPING)' : gap < 0.6 ? ' (too tight to walk)' : ''}`,
          })
          break
        }
        case 'delete_object': {
          const ref = String(a.item_ref ?? a.item_id ?? '').trim()
          const target = resolveItemRef(useScene.getState().scene.items, ref, refCtx())
          if (!target) { results.push({ tool: call.name, ok: false, error: `no item matches "${ref}"` }); break }
          s.removeItem(target.id)
          rec({ kind: 'delete_object', itemId: target.id, assetKey: target.assetKey })
          results.push({ tool: call.name, ok: true, detail: `removed ${target.assetKey}` })
          break
        }
        case 'swap_object': {
          const ref = String(a.item_ref ?? a.item_id ?? '').trim()
          const target = resolveItemRef(useScene.getState().scene.items, ref, refCtx())
          if (!target) { results.push({ tool: call.name, ok: false, error: `no item matches "${ref}"` }); break }
          const newKey = String(a.new_asset_key)
          const newAsset = getAsset(newKey)
          if (!newAsset) { results.push({ tool: call.name, ok: false, error: `unknown asset: ${newKey}` }); break }
          const dims = newAsset.dimensions
          // Keep the pose; reflow off neighbours for the new footprint (ignoring itself).
          const fpSrc = getMeasuredFootprint(newKey) ?? dims
          const others = useScene.getState().scene.items.filter((it) => it.id !== target.id)
          const slide: Vec2 = [Math.sin((target.rotation * Math.PI) / 180), Math.cos((target.rotation * Math.PI) / 180)]
          // Swap keeps the item even if the new footprint can't be made fully clear — the
          // user asked to change THIS item, not to lose it; best-effort position is fine.
          const pos = findFreePosition(others, target.position, { width: fpSrc.width, depth: fpSrc.depth }, target.rotation, slide, { zone: zoneForPoint(s.scene.zones, target.position), obstacles: sceneObstacles(s.scene, dims.height) }).position
          s.updateItem(target.id, { assetKey: newKey, dimensions: dims, position: pos })
          rec({ kind: 'swap_object', itemId: target.id, fromAsset: target.assetKey, toAsset: newKey })
          results.push({ tool: call.name, ok: true, detail: `${target.assetKey} → ${newKey}` })
          break
        }
        case 'duplicate_object': {
          const ref = String(a.item_ref ?? a.item_id ?? '').trim()
          const src = resolveItemRef(useScene.getState().scene.items, ref, refCtx())
          if (!src) { results.push({ tool: call.name, ok: false, error: `no item matches "${ref}"` }); break }
          const fpSrc = getMeasuredFootprint(src.assetKey) ?? src.dimensions
          // If an `at:` is given, drop the copy there; otherwise place it beside the original.
          let seed: Vec2
          let rot = src.rotation
          if (a.at != null) {
            const r = resolveAt(reg, { width: fpSrc.width, depth: fpSrc.depth }, a.at as string | AtSpec)
            if ('error' in r) { results.push({ tool: call.name, ok: false, error: r.error }); break }
            seed = r.pose.position
            rot = r.pose.rotation
          } else {
            const side: Vec2 = [Math.cos((src.rotation * Math.PI) / 180), -Math.sin((src.rotation * Math.PI) / 180)]
            seed = [src.position[0] + side[0] * fpSrc.width, src.position[1] + side[1] * fpSrc.width]
          }
          const slide: Vec2 = [Math.cos((rot * Math.PI) / 180), -Math.sin((rot * Math.PI) / 180)]
          const dupFound = findFreePosition(useScene.getState().scene.items, seed, { width: fpSrc.width, depth: fpSrc.depth }, rot, slide, { zone: zoneForPoint(s.scene.zones, seed), obstacles: sceneObstacles(s.scene, src.dimensions.height) })
          if (!dupFound.ok) {
            results.push({ tool: call.name, ok: false, error: `no clear floor space for the copy — blocked by ${dupFound.blockedBy}. Pick a different spot with at:.` })
            break
          }
          const pos = dupFound.position
          const copy: ItemNode = {
            ...src,
            id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            position: pos,
            rotation: rot,
          }
          s.addItem(copy)
          rec({ kind: 'duplicate_object', itemId: copy.id, assetKey: copy.assetKey })
          results.push({ tool: call.name, ok: true, detail: `duplicated ${src.assetKey}` })
          break
        }
        case 'clear_region': {
          const zoneId = resolveRegion(reg, String(a.region ?? a.zone_waypoint))
          const zone = s.scene.zones.find((z) => z.id === zoneId)
          if (!zone) { results.push({ tool: call.name, ok: false, error: `unknown region: ${a.region ?? a.zone_waypoint}` }); break }
          const inside = s.scene.items.filter((it) => zoneForPoint([zone], it.position))
          s.removeItems(inside.map((it) => it.id))
          rec({ kind: 'clear_region', region: String(a.region ?? a.zone_waypoint), count: inside.length })
          results.push({ tool: call.name, ok: true, detail: `cleared ${inside.length} item${inside.length === 1 ? '' : 's'} from ${zone.name}` })
          break
        }
        case 'scale_object': {
          const ref = String(a.item_ref ?? a.item_id ?? '').trim()
          const target = resolveItemRef(useScene.getState().scene.items, ref, refCtx())
          if (!target) { results.push({ tool: call.name, ok: false, error: `no item matches "${ref}"` }); break }
          const factor = Number(a.factor)
          const res = scaleObject(target, factor)
          if (!res.ok) { results.push({ tool: call.name, ok: false, error: res.error }); break }
          s.updateItem(target.id, { dimensions: res.dimensions })
          rec({ kind: 'scale_object', itemId: target.id, assetKey: target.assetKey, factor })
          results.push({ tool: call.name, ok: true, detail: `scaled ${target.assetKey} ×${factor}` })
          break
        }
        case 'furnish_room': {
          // Scheme compiler: one declarative spec → a composed furniture group, expanded
          // deterministically (schemes.ts) through this same dispatch (recursion = the
          // ordinary place_object path, so collision/undo/edit-memory all apply).
          const region = String(a.region ?? a.zone_waypoint ?? '')
          const groups = (Array.isArray(a.groups) ? a.groups : []) as GroupSpec[]
          const out = furnishRoom(reg, region, groups, (calls) => dispatch(calls, onRender))
          results.push({ tool: call.name, ok: out.ok, detail: out.detail || undefined, error: out.error })
          break
        }
        case 'design_apartment': {
          // Whole-apartment compile: palette across every wall/floor in one pass, then one
          // furnish_room expansion per room. The transcript shows ONE line per room.
          const lines: string[] = []
          const wallMat = (a.palette as Record<string, unknown> | undefined)?.walls as Material | undefined
          const floorMat = (a.palette as Record<string, unknown> | undefined)?.floors as Material | undefined
          if (wallMat?.name) {
            for (const w of useScene.getState().scene.walls) s.setWallMaterial(w.id, wallMat)
            rec({ kind: 'wall_material', wall: 'all walls', material: wallMat.name })
            lines.push(`walls → ${wallMat.name}`)
          }
          if (floorMat?.name) {
            for (const z of useScene.getState().scene.zones) s.setZoneFloor(z.id, floorMat)
            rec({ kind: 'floor_material', region: 'all rooms', material: floorMat.name })
            lines.push(`floors → ${floorMat.name}`)
          }
          const rooms = (Array.isArray(a.rooms) ? a.rooms : []) as { region: string; groups: GroupSpec[] }[]
          let anyOk = lines.length > 0
          for (const room of rooms) {
            const out = furnishRoom(reg, String(room.region), room.groups ?? [], (calls) => dispatch(calls, onRender))
            anyOk = anyOk || out.ok
            lines.push(out.ok ? out.detail : `${room.region}: ${out.error ?? 'nothing placed'}`)
          }
          results.push({ tool: call.name, ok: anyOk, detail: lines.join('\n') || undefined, error: anyOk ? undefined : 'nothing applied' })
          break
        }
        case 'design_services': {
          // The MEP pass. The model decides THAT the flat needs its services designed; what
          // each room actually needs — and where every point goes — is computed from the
          // room's use and the scene's geometry (services.ts). Coordinates never come from
          // the model, and the per-room reasoning rides along as the annotation note so it
          // reaches the drawing schedules.
          const out = designServices(reg, useScene.getState().scene, zoneFloorArea, (calls) => dispatch(calls, onRender))
          const detail = [...out.lines, ...out.notes.map((n) => `⚠ ${n}`)].join('\n')
          results.push({
            tool: call.name,
            ok: out.ok,
            detail: detail || undefined,
            error: out.ok ? undefined : 'no rooms to service',
          })
          break
        }
        case 'annotate_construction': {
          const kindRaw = String(a.kind ?? '')
          if (!isAnnotationKind(kindRaw)) {
            results.push({ tool: call.name, ok: false, error: `unknown annotation kind: ${kindRaw}. Use one of: ${Object.keys(ANNOTATION_META).join(', ')}` })
            break
          }
          const meta = ANNOTATION_META[kindRaw]
          // `at` accepts a bare waypoint string or an object with ref/relation/relative_to/align.
          const at = a.at as string | Record<string, unknown> | undefined
          const atRef = typeof at === 'string' ? at : at?.ref != null ? String(at.ref) : undefined
          const relation = typeof at === 'object' && at?.relation ? (String(at.relation) as WallRelation) : undefined
          const relativeTo = typeof at === 'object' && at?.relative_to ? String(at.relative_to) : undefined
          const alignRaw = typeof at === 'object' ? at?.align : undefined
          const t = alignRaw === 'left' ? 0.15 : alignRaw === 'right' ? 0.85 : typeof alignRaw === 'number' ? Math.max(0, Math.min(1, alignRaw)) : 0.5

          let wallId: string | undefined
          let position: Vec2 | null = null
          let label = ''

          const wallRef = relation && relativeTo ? { relation, relativeTo } : atRef ? { name: atRef } : null
          // Wall-mounted kinds (and remove_wall) need a wall; point kinds prefer a region but
          // accept a wall. Try the wall path first when a wall waypoint is named.
          const namesWall = wallRef && (wallRef.relation || (wallRef.name?.startsWith('wall:')))
          if (meta.onWall || namesWall) {
            wallId = wallRef ? resolveWall(reg, wallRef) ?? undefined : undefined
            // A wall-mounted kind named a ROOM rather than a wall — "put an AC unit in the
            // master bedroom" is the natural phrasing and the resolver emits it, so pick a
            // wall of that room instead of failing. AC goes on an exterior wall (the
            // condenser has to reach outside); everything else takes the longest wall.
            if (!wallId && atRef && meta.onWall && kindRaw !== 'remove_wall') {
              const candidates = regionWalls(reg, atRef)
              const preferExterior = kindRaw === 'ac_unit'
              const pick =
                (preferExterior
                  ? candidates.find((c) => s.scene.walls.find((w) => w.id === c.surf.wallId)?.exterior)
                  : undefined) ?? candidates[0]
              wallId = pick?.surf.wallId
            }
            const wall = wallId ? s.scene.walls.find((w) => w.id === wallId) : undefined
            if (!wall) {
              results.push({ tool: call.name, ok: false, error: `could not resolve a wall for ${kindRaw} from ${JSON.stringify(at)}` })
              break
            }
            const frac = kindRaw === 'remove_wall' ? 0.5 : t
            position = [wall.start[0] + (wall.end[0] - wall.start[0]) * frac, wall.start[1] + (wall.end[1] - wall.start[1]) * frac]
            label = atRef ?? `${relation} ${relativeTo}`
          } else {
            // Point in a room — resolve a region centroid.
            const zoneId = atRef ? resolveRegion(reg, atRef) : null
            const zone = zoneId ? s.scene.zones.find((z) => z.id === zoneId) : undefined
            if (!zone) {
              results.push({ tool: call.name, ok: false, error: `could not resolve a location for ${kindRaw} from ${JSON.stringify(at)} — name a room (region:*) or a wall (wall:*)` })
              break
            }
            const n = zone.polygon.length
            position = [zone.polygon.reduce((sm, p) => sm + p[0], 0) / n, zone.polygon.reduce((sm, p) => sm + p[1], 0) / n]
            label = atRef ?? zone.name
          }

          const ann: AnnotationNode = {
            id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'annotation',
            kind: kindRaw,
            position: position!,
            wallId,
            height: meta.height,
            note: a.note != null ? String(a.note) : undefined,
          }
          s.addAnnotation(ann)
          rec({ kind: 'annotate_construction', annotationId: ann.id, annotationKind: kindRaw, where: label })
          const flag = meta.structural ? ' — flagged for structural verification' : ''
          results.push({ tool: call.name, ok: true, detail: `${meta.label} at ${label}${flag}` })
          break
        }
        case 'remove_annotation': {
          const ref = String(a.annotation_ref ?? a.annotation_id ?? '').trim()
          const anns = s.scene.annotations ?? []
          if (!anns.length) { results.push({ tool: call.name, ok: false, error: 'no construction annotations to remove' }); break }
          // Match by exact id, else by kind (most recent of that kind), else 'last'/'it' → most recent.
          let target = anns.find((n) => n.id === ref)
          if (!target && isAnnotationKind(ref)) target = [...anns].reverse().find((n) => n.kind === ref)
          if (!target && (ref === '' || ref === 'last' || ref === 'it' || ref === 'that')) target = anns[anns.length - 1]
          if (!target) { results.push({ tool: call.name, ok: false, error: `no annotation matches "${ref}"` }); break }
          s.removeAnnotation(target.id)
          results.push({ tool: call.name, ok: true, detail: `removed ${ANNOTATION_META[target.kind].label}` })
          break
        }
        case 'set_budget': {
          const amount = Number(a.amount_egp)
          if (!Number.isFinite(amount)) { results.push({ tool: call.name, ok: false, error: `invalid amount: ${a.amount_egp}` }); break }
          const target = amount > 0 ? Math.round(amount) : null
          useShopDrawer.getState().setBudget(target)
          results.push({ tool: call.name, ok: true, detail: target ? `budget EGP ${target.toLocaleString('en-EG')}` : 'budget cleared' })
          break
        }
        case 'describe_scene': {
          const region = a.region != null ? String(a.region) : null
          const text = describeScene(useScene.getState().scene, reg, region)
          results.push({ tool: call.name, ok: true, detail: text })
          break
        }
        case 'set_lighting': {
          const preset = String(a.preset) as LightingPreset
          if (!LIGHTING.includes(preset)) { results.push({ tool: call.name, ok: false, error: `unknown preset: ${a.preset}` }); break }
          s.setLighting(preset)
          rec({ kind: 'lighting', preset })
          results.push({ tool: call.name, ok: true, detail: preset })
          break
        }
        case 'set_lighting_intensity': {
          const level = Number(a.level)
          if (!Number.isFinite(level)) { results.push({ tool: call.name, ok: false, error: `invalid level: ${a.level}` }); break }
          const clamped = Math.max(0, Math.min(1, level))
          s.setLightingIntensity(clamped)
          rec({ kind: 'lighting_intensity', level: clamped })
          results.push({ tool: call.name, ok: true, detail: `intensity ${Math.round(clamped * 100)}%` })
          break
        }
        case 'set_time_of_day': {
          const hour = Number(a.hour)
          if (!Number.isFinite(hour)) { results.push({ tool: call.name, ok: false, error: `invalid hour: ${a.hour}` }); break }
          const h = ((hour % 24) + 24) % 24
          s.setTimeOfDay(h)
          rec({ kind: 'time_of_day', hour: h })
          results.push({ tool: call.name, ok: true, detail: `${h.toFixed(0)}:00` })
          break
        }
        case 'apply_style_profile': {
          useStyleProfile.getState().setActive(String(a.profile_id))
          rec({ kind: 'profile', profileId: String(a.profile_id) })
          results.push({ tool: call.name, ok: true, detail: String(a.profile_id) })
          break
        }
        case 'undo': {
          const n = typeof a.n === 'number' ? Math.max(1, Math.floor(a.n)) : 1
          let done = 0
          while (done < n && useUndoStack.getState().undo()) done += 1
          results.push({ tool: call.name, ok: done > 0, detail: done ? `undid ${done} step${done === 1 ? '' : 's'}` : undefined, error: done ? undefined : 'nothing to undo' })
          break
        }
        case 'redo': {
          const n = typeof a.n === 'number' ? Math.max(1, Math.floor(a.n)) : 1
          let done = 0
          while (done < n && useUndoStack.getState().redo()) done += 1
          results.push({ tool: call.name, ok: done > 0, detail: done ? `redid ${done} step${done === 1 ? '' : 's'}` : undefined, error: done ? undefined : 'nothing to redo' })
          break
        }
        case 'save_state': {
          useSceneHistory.getState().save(String(a.name))
          results.push({ tool: call.name, ok: true, detail: `saved "${a.name}"` })
          break
        }
        case 'restore_state': {
          const ok = useSceneHistory.getState().restore(String(a.name))
          results.push({ tool: call.name, ok, detail: ok ? `restored "${a.name}"` : undefined, error: ok ? undefined : `no saved state "${a.name}"` })
          break
        }
        case 'peek_room': {
          // Resolve the room, then hand it to the caller: the picture itself is rendered and
          // uploaded asynchronously, and dispatch is synchronous.
          const region = String(a.region ?? '')
          const zoneId = resolveRegion(reg, region)
          const zone = zoneId ? s.scene.zones.find((z) => z.id === zoneId) : null
          if (!zone) {
            results.push({ tool: call.name, ok: false, error: `unknown region '${region}' — use a region waypoint, e.g. region:living` })
            break
          }
          onLook?.(zone.id, zone.name)
          results.push({ tool: call.name, ok: true, detail: `looking at ${zone.name}`, lookedAtZone: zone.name })
          break
        }
        case 'render_view': {
          const vw = (a.view_waypoint as string) ?? null
          onRender?.(vw)
          results.push({ tool: call.name, ok: true, detail: vw ?? 'current view', renderViewWaypoint: vw })
          break
        }
        case 'query_region': {
          const match = queryRegion(reg, String(a.description))
          results.push({ tool: call.name, ok: !!match, detail: match ?? undefined, error: match ? undefined : 'no match' })
          break
        }
        case 'list_scene':
          results.push({ tool: call.name, ok: true })
          break
        default:
          results.push({ tool: call.name, ok: false, error: `unknown tool: ${call.name}` })
      }
    } catch (err) {
      results.push({ tool: call.name, ok: false, error: err instanceof Error ? err.message : String(err) })
    }
  }

  // NOTE: the camera deliberately does NOT move when the agent edits. The user owns the view;
  // an agent edit that yanks the camera reads as a cut-scene and hides what else changed.
  // (`focusOnWaypoint` is the one exception — ask_user pointing at what it's asking about.)
  return results
}
