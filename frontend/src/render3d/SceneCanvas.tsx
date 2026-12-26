/**
 * SceneCanvas — the real-time 3D view of the Scene IR (the workspace canvas).
 *
 * This is the WORK surface, not a toy. It renders the scene through a proper PBR pipeline:
 * image-based lighting (a self-contained studio environment), ACES filmic tone mapping,
 * procedurally-textured physical materials (albedo + normal + roughness, real-world tiled),
 * soft + contact shadows, and GTAO-class ambient occlusion. Walls are SEGMENTED around
 * their openings — doors and windows are genuinely cut out, with glass in the window voids —
 * so light and views read through instead of a sealed box. Everything stays interactive and
 * 100% faithful to the Scene IR.
 *
 * Floor-plan coordinates (x east, y north, metres) map to three.js world as [x, up, -y].
 * Furniture is dimensioned placeholder boxes until GLB assets are wired in.
 *
 * The canvas also TEACHES the spatial vocabulary: hovering a wall/floor highlights it and
 * labels it ("back wall", "living room") so the frame of reference is learned by looking.
 */
import { Component, Suspense, lazy, memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree, useStore } from '@react-three/fiber'
import { Html, Environment, Lightformer, ContactShadows, SoftShadows, Edges, useGLTF, PerformanceMonitor, useProgress, Sky } from '@react-three/drei'
import { EffectComposer, N8AO, Bloom, SMAA, Vignette } from '@react-three/postprocessing'
// Path tracing is dev-only and OFF for everyone by default (path-trace-store). Lazy-load it so
// the heavy `three-gpu-pathtracer` dependency never enters a normal user's bundle and no
// WebGLPathTracer is constructed at startup — it's pulled in only if a dev enables the tracer.
const PathTracer = lazy(() => import('./PathTracer'))
import PathTraceBadge from './PathTraceBadge'
import { registerCapture, clearCapture, registerCameraProbe, clearCameraProbe } from './capture'
import { usePathTrace } from './path-trace-store'
import { useScene } from '../scene/store'
import { isOutdoorZone, hasOutdoor } from '../scene/outdoor'
import { useSelection } from '../scene/selection'
import { useRenderSettings } from '../scene/render-settings'
import { buildWaypoints, surfaceLabels, regionLabels, prettyLabel, type WaypointRegistry } from '../scene/waypoints'
import CameraRig from './CameraRig'
import ItemGizmo from './ItemGizmo'
import { useCameraRig } from './camera-rig'
import { sunForHour } from '../scene/time-of-day'
import { getMaps, mapsReady, whenMapsReady, materialKind, tileSizeFor, dispScaleFor, tintColor, antiTileOnBeforeCompile, type MaterialKind, type MaterialMaps } from './textures'
import { wallPieces } from './wall-segments'
import { OpeningDecor, Cornice, CeilingFixture, Kitchenette, WallPlates } from './decor'
import { FixtureLights } from './fixtures'
import CabinetUnit from './cabinet'
import { isCabinetItem } from '../scene/kitchen-assets'
import { zoneHasCabinets } from '../scene/kitchen-layout'
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'

// Shader tables required for rectAreaLight — one-time module init.
RectAreaLightUniformsLib.init()
import { getAsset, allAssets } from '../scene/asset-catalog'
import { setMeasuredFootprint } from '../scene/asset-metrics'
import type { AnnotationNode, ItemNode, LightingPreset, Material, OpeningNode, Scene, WallNode, ZoneNode } from '../scene/types'
import { ANNOTATION_META } from '../scene/construction'
import { useMarkupLayer } from './markup-store'
import { usePlacePicker, dropArmedAt } from '../scene/place-picker'
import { yawToThree } from './orientation'

/**
 * Top of the finished floor, in metres. Every zone's floor plane sits here and everything
 * that stands in a room is grounded to it.
 *
 * It is not zero, and that used to be a silent bug: floors were drawn at 0.02 while furniture
 * was grounded at 0, so every piece in the flat was sunk 2 cm into its own floor. Invisible on
 * a sofa with legs; fatal for a rug, which is only 2 cm thick — the floor swallowed it whole,
 * and where the floor's displacement map (±3 mm) crossed the rug it punched through in
 * patches. Both symptoms, one number.
 */
const FLOOR_Y = 0.02

/**
 * Extra lift for things that lie flat ON the floor — rugs.
 *
 * Floor planes carry a displacement map applied about FLOOR_Y with a -half bias, so the
 * finished surface can stand up to half of `dispScale` proud of it. The largest set in
 * textures.ts is 0.014, i.e. the floor can reach 7 mm above FLOOR_Y. A scanned carpet is
 * mostly a thin sheet with its visible face barely above its own base, so resting one exactly
 * on FLOOR_Y lets the floor punch through it in patches wherever the displacement rises.
 *
 * 12 mm clears the worst case with margin and is still far too little to read as floating.
 */
const RUG_LIFT = 0.012

const WALL_THICKNESS = 0.12
const GLASS_THICKNESS = 0.04
const BASEBOARD_H = 0.1 // skirting height (m)
const FRAME_W = 0.06 // window/door casing face width (m)
const FRAME_D = WALL_THICKNESS + 0.03 // casing sits slightly proud of both wall faces
const MULLION_W = 0.032 // sash bar width (m)
const TRIM_COLOR = '#F1EDE6' // painted trim — casings, mullions
const CEILING_DEFAULT = '#EFEAE3' // white plaster
const HIGHLIGHT = '#B5966D' // wright-accent

// Module counter behind sceneVersion (see SceneCanvas) — a remount key per scene edit.
let nextSceneVersion = 1

/** Darken a hex colour by a fraction (0.08 = 8% darker) for baseboard trim off the wall colour. */
function darken(hex: string, f: number): string {
  const c = new THREE.Color(hex)
  c.multiplyScalar(1 - f)
  return `#${c.getHexString()}`
}

/** Per-class normal-map strength — stronger relief on tactile materials (stone grout, wood
 *  grain, brick mortar), gentle on plaster so it stays a smooth wall. */
const normalScaleByKind: Record<MaterialKind, THREE.Vector2> = {
  wood: new THREE.Vector2(1.0, 1.0),
  stone: new THREE.Vector2(0.85, 0.85),
  plaster: new THREE.Vector2(0.5, 0.5),
  fabric: new THREE.Vector2(1.1, 1.1),
  generic: new THREE.Vector2(0.9, 0.9),
}

/** Extra physical params per surface class (roughness/albedo come from the maps). */
const pbrByKind: Record<MaterialKind, Record<string, number>> = {
  wood: { clearcoat: 0.12, clearcoatRoughness: 0.5, envMapIntensity: 0.8 },
  stone: { clearcoat: 0.2, clearcoatRoughness: 0.3, envMapIntensity: 1.0 },
  plaster: { envMapIntensity: 0.5 },
  fabric: { sheen: 0.5, sheenRoughness: 0.8, envMapIntensity: 0.3 },
  generic: { envMapIntensity: 0.6 },
}

const LIGHTING: Record<LightingPreset, { sun: number; sunColor: string; sunPos: [number, number, number]; env: number; envColor: string }> = {
  soft_diffuse: { sun: 1.1, sunColor: '#fff6ec', sunPos: [6, 14, 8], env: 1.0, envColor: '#eef2f6' },
  midday: { sun: 3.2, sunColor: '#fff4e0', sunPos: [4, 18, 10], env: 0.9, envColor: '#dfeaff' },
  golden_hour: { sun: 3.6, sunColor: '#ffb066', sunPos: [-14, 6, 5], env: 0.55, envColor: '#ffd9b0' },
  evening: { sun: 1.6, sunColor: '#ff9d5c', sunPos: [-10, 5, 3], env: 0.35, envColor: '#3a4a66' },
}

type ThreePointerEvent = { stopPropagation: () => void }
type PointerEvts = {
  onPointerOver?: (e: ThreePointerEvent) => void
  onPointerOut?: (e: ThreePointerEvent) => void
  onClick?: (e: ThreePointerEvent) => void
}

/** Deterministic 0..1 from a string — per-surface UV jitter seed (anti-tiling). */
function seed01(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return ((h >>> 0) % 997) / 997
}

/** Build a box whose UVs are scaled so the texture tiles at real-world size. `ou`/`ov`
 *  shift the tile origin — used to keep one wall's pieces continuous and to de-align
 *  different surfaces so identical walls don't repeat in lockstep. */
function useTiledBox(w: number, h: number, d: number, tile: number, ou = 0, ov = 0) {
  return useMemo(() => {
    const g = new THREE.BoxGeometry(w, h, d)
    scaleUV(g, w / tile, h / tile, ou, ov)
    return g
  }, [w, h, d, tile, ou, ov])
}
/** Build a plane whose UVs are scaled so the texture tiles at real-world size.
 *  `segs` subdivides the mesh for displacement — 0 means no subdivision (wall/ceiling use). */
function useTiledPlane(w: number, h: number, tile: number, segs = 0, ou = 0, ov = 0) {
  return useMemo(() => {
    const sw = segs > 0 ? Math.max(4, Math.min(48, Math.ceil(w * segs))) : 1
    const sh = segs > 0 ? Math.max(4, Math.min(48, Math.ceil(h * segs))) : 1
    const g = new THREE.PlaneGeometry(w, h, sw, sh)
    scaleUV(g, w / tile, h / tile, ou, ov)
    return g
  }, [w, h, tile, segs, ou, ov])
}
/** The surface of a room that is not a rectangle, centred on its bounding box with the same UVs as
 *  the plane would have, so finishes tile the same. Null for a rectangle: the plane is cheaper and
 *  can carry displacement. `flip` mirrors it for the ceiling, which is turned the other way up. */
function useRoomShape(polygon: ZoneNode['polygon'], tile: number, ou = 0, ov = 0, flip = false) {
  const geo = useMemo(() => {
    const xs = polygon.map((p) => p[0]), ys = polygon.map((p) => p[1])
    const x0 = Math.min(...xs), y0 = Math.min(...ys)
    const w = Math.max(...xs) - x0, h = Math.max(...ys) - y0
    let twice = 0
    polygon.forEach(([x, y], i) => { const [nx, ny] = polygon[(i + 1) % polygon.length]; twice += x * ny - nx * y })
    if (Math.abs(Math.abs(twice) / 2 - w * h) < 0.02) return null
    const g = new THREE.ShapeGeometry(new THREE.Shape(polygon.map(([x, y]) => new THREE.Vector2(x - x0 - w / 2, (y - y0 - h / 2) * (flip ? -1 : 1)))))
    const pos = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / tile + ou, (pos.getY(i) + h / 2) / tile + ov)
    return g
  }, [polygon, tile, ou, ov, flip])
  return geo
}
function scaleUV(g: THREE.BufferGeometry, sx: number, sy: number, ox = 0, oy = 0) {
  const uv = g.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx + ox, uv.getY(i) * sy + oy)
  uv.needsUpdate = true
}

/** Resolve a material's maps without ever showing the black "still-decoding" texture. If the
 *  target set is already loaded we use it directly; otherwise we display the instant procedural
 *  version of the same material as a placeholder and swap to the photo once it decodes. */
function useStableMaps(name: string, color: string, pbr: boolean): { maps: MaterialMaps; tile: number; dispScale: number } {
  const [, bump] = useState(0)

  // Kick off the (async) decode for the target set; force a re-render once it lands so the
  // derived `ready` below flips. Synchronous procedural sets are already ready and skip this.
  useEffect(() => {
    if (mapsReady(name, color, pbr)) return
    let cancelled = false
    whenMapsReady(name, color, pbr).then(() => { if (!cancelled) bump((n) => n + 1) })
    return () => { cancelled = true }
  }, [name, color, pbr])

  // Derived during render: show the real photo only once decoded, else the instant procedural
  // stand-in of the same material — never the black, still-loading texture.
  const ready = mapsReady(name, color, pbr)
  const maps = ready ? getMaps(name, color, pbr) : getMaps(name, color, false)
  const tile = tileSizeFor(name, ready ? pbr : false)
  // Displacement only active once the real set (including its disp map) has decoded.
  const dispScale = ready ? dispScaleFor(name, pbr) : 0
  return { maps, tile, dispScale }
}

/** A "clear"/"glass" finish renders as a transmissive pane (same look as window glazing) rather
 *  than a textured surface — for glass partition walls and glazed dividers. */
function isGlassFinish(name: string): boolean {
  return /\b(glass|clear)\b/.test(name.toLowerCase())
}

function TexturedBox({ size, position, rotY, material, glow, outline, events, uvOrigin, uvSeed }: {
  size: [number, number, number]; position: [number, number, number]; rotY: number
  material: Material; glow?: number; outline?: boolean; events?: PointerEvts
  /** Tile origin in metres (piece offset along/up its parent surface) — keeps a segmented
   *  wall's texture continuous across its pieces. */
  uvOrigin?: [number, number]
  /** Per-surface jitter key so identical surfaces don't tile in lockstep. */
  uvSeed?: string
}) {
  const [w, h, d] = size
  const pbr = useRenderSettings((s) => s.texturePbr)
  const kind = materialKind(material.name)
  const { maps, tile } = useStableMaps(material.name, material.color, pbr)
  const ou = (uvOrigin ? uvOrigin[0] / tile : 0) + (uvSeed ? seed01(uvSeed) : 0)
  const ov = (uvOrigin ? uvOrigin[1] / tile : 0) + (uvSeed ? seed01(uvSeed + 'v') : 0)
  const geo = useTiledBox(w, h, d, tile, ou, ov)
  if (isGlassFinish(material.name)) {
    return (
      // Distinct key from the textured branch below so switching finishes remounts the mesh
      // instead of mutating one three.js mesh across the geometry-prop ↔ boxGeometry-child
      // boundary — that in-place swap throws in the r3f reconciler and blanks the app.
      <mesh key="glass" position={position} rotation={[0, rotY, 0]} {...events}>
        <boxGeometry args={[w, h, GLASS_THICKNESS]} />
        <meshPhysicalMaterial
          color={material.color || '#bcd2da'} transmission={0.92} roughness={0.05} thickness={0.05}
          ior={1.5} metalness={0} transparent envMapIntensity={1}
          emissive={HIGHLIGHT} emissiveIntensity={glow ?? 0}
        />
        {outline && <Edges color={HIGHLIGHT} lineWidth={2} />}
      </mesh>
    )
  }
  return (
    <mesh key="tex" geometry={geo} position={position} rotation={[0, rotY, 0]} castShadow receiveShadow {...events}>
      <meshPhysicalMaterial
        map={maps.map}
        color={tintColor(maps, material.color)}
        normalMap={maps.normalMap}
        roughnessMap={maps.roughnessMap}
        aoMap={maps.aoMap}
        normalScale={normalScaleByKind[kind]}
        emissive={HIGHLIGHT}
        emissiveIntensity={glow ?? 0}
        onBeforeCompile={antiTileOnBeforeCompile}
        {...pbrByKind[kind]}
      />
      {outline && <Edges color={HIGHLIGHT} lineWidth={2} />}
    </mesh>
  )
}

/** Daylight entering through a window: a soft area light in the opening plane, facing the
 *  room. This fakes the dominant interior GI path (sky light bouncing in through openings)
 *  that flat env light cannot produce — rooms get a bright-near-window gradient. No shadows
 *  (rectAreaLight can't cast them), so it layers cleanly under the shadow-casting sun. */
const WindowLight = memo(function WindowLight({ opening, wall, roomCenter, intensity, color }: {
  opening: OpeningNode; wall: WallNode; roomCenter: [number, number]; intensity: number; color: string
}) {
  const dx = wall.end[0] - wall.start[0], dy = wall.end[1] - wall.start[1]
  const len = Math.hypot(dx, dy) || 1
  const c = opening.position * len
  const px = wall.start[0] + (dx / len) * c
  const py = wall.start[1] + (dy / len) * c
  const y0 = opening.sill ?? 0.9
  const ymid = y0 + opening.height / 2
  // Wall normal that points toward the room interior (scene XY; world Z = -sceneY).
  let nx = -dy / len, ny = dx / len
  if ((roomCenter[0] - px) * nx + (roomCenter[1] - py) * ny < 0) { nx = -nx; ny = -ny }
  const pos: [number, number, number] = [px + nx * 0.1, ymid, -(py + ny * 0.1)]
  // rectAreaLight emits along local -Z; yaw so the emit direction equals the inward normal
  // in world space (world facing after yaw θ is (−sinθ, 0, −cosθ); we need (nx, 0, −ny)).
  const yaw = Math.atan2(-nx, ny)
  return (
    <rectAreaLight
      position={pos}
      rotation={[0, yaw, 0]}
      width={opening.width}
      height={opening.height}
      intensity={intensity}
      color={color}
    />
  )
})

/** Casing + sash for one opening — the geometry that makes a hole read as architecture.
 *  Rendered in the wall's local frame (positions along the wall via ux/uy, like wall pieces).
 *  Windows: head + jambs + stool + centre mullion / transom bar. Doors: head + jambs only. */
function OpeningFrame({ opening, wallLen, ux, uy, sx, sy, rotY, wallHeight }: {
  opening: OpeningNode; wallLen: number; ux: number; uy: number; sx: number; sy: number
  rotY: number; wallHeight: number
}) {
  const c = opening.position * wallLen
  const halfW = opening.width / 2
  const y0 = opening.type === 'window' ? (opening.sill ?? 0.9) : 0
  const y1 = Math.min(wallHeight, y0 + opening.height)
  const at = (px: number, py: number): [number, number, number] => [sx + ux * px, py, -(sy + uy * px)]
  const trim = <meshStandardMaterial color={TRIM_COLOR} roughness={0.45} metalness={0} />
  const boxes: { pos: [number, number, number]; size: [number, number, number] }[] = [
    // head (top casing) spans the opening plus both jamb faces
    { pos: at(c, y1 + FRAME_W / 2), size: [opening.width + FRAME_W * 2, FRAME_W, FRAME_D] },
    // jambs
    { pos: at(c - halfW - FRAME_W / 2, (y0 + y1) / 2), size: [FRAME_W, y1 - y0, FRAME_D] },
    { pos: at(c + halfW + FRAME_W / 2, (y0 + y1) / 2), size: [FRAME_W, y1 - y0, FRAME_D] },
  ]
  if (opening.type === 'window') {
    // stool (bottom casing), slightly deeper so it reads as a sill ledge
    boxes.push({ pos: at(c, y0 - FRAME_W / 2), size: [opening.width + FRAME_W * 2, FRAME_W, FRAME_D + 0.04] })
    // sash bars: centre mullion on wide windows, transom at mid-height on tall ones
    if (opening.width > 0.9) boxes.push({ pos: at(c, (y0 + y1) / 2), size: [MULLION_W, y1 - y0, GLASS_THICKNESS + 0.03] })
    if (y1 - y0 > 1.1) boxes.push({ pos: at(c, (y0 + y1) / 2), size: [opening.width, MULLION_W, GLASS_THICKNESS + 0.03] })
  }
  return (
    <group>
      {boxes.map((b, i) => (
        <mesh key={i} position={b.pos} rotation={[0, rotY, 0]} castShadow receiveShadow>
          <boxGeometry args={b.size} />
          {trim}
        </mesh>
      ))}
    </group>
  )
}

// memo: the store preserves each unchanged node's reference across an edit, so moving one
// item must not re-reconcile every wall. Props are all ref-stable (openings array identity is
// kept when only items change; label is a stable string; callbacks are stabilized upstream).
const Wall = memo(function Wall({ wall, openings, label, hovered, selected, onHover, onSelect }: {
  wall: WallNode; openings: OpeningNode[]; label: string | null; hovered: boolean; selected: boolean
  onHover: (id: string | null) => void; onSelect: (s: { kind: 'wall'; id: string }) => void
}) {
  const pieces = useMemo(() => wallPieces(wall, openings), [wall, openings])
  const dx = wall.end[0] - wall.start[0], dy = wall.end[1] - wall.start[1]
  const L = Math.hypot(dx, dy) || 1
  const ux = dx / L, uy = dy / L
  const rotY = Math.atan2(dy, dx)
  const events: PointerEvts = {
    onPointerOver: (e) => { e.stopPropagation(); onHover(wall.id) },
    onPointerOut: (e) => { e.stopPropagation(); onHover(null) },
    onClick: (e) => { e.stopPropagation(); onSelect({ kind: 'wall', id: wall.id }) },
  }
  // Selection reads as a crisp outline (below); no emissive glow. Hover reads as the callout.
  const glow = 0
  const mx = (wall.start[0] + wall.end[0]) / 2
  const my = (wall.start[1] + wall.end[1]) / 2
  // Baseboard trim: white on plaster walls, else the wall colour 8% darker.
  const baseColor = materialKind(wall.material.name) === 'plaster' ? CEILING_DEFAULT : darken(wall.material.color, 0.08)

  return (
    <group>
      {pieces.map((p, i) => {
        const pos: [number, number, number] = [wall.start[0] + ux * p.cx, (p.y0 + p.y1) / 2, -(wall.start[1] + uy * p.cx)]
        if (p.kind === 'glass') {
          return (
            <mesh key={i} position={pos} rotation={[0, rotY, 0]} {...events}>
              <boxGeometry args={[p.width, p.y1 - p.y0, GLASS_THICKNESS]} />
              <meshPhysicalMaterial color="#dfe9ec" transmission={0.96} roughness={0.03} thickness={0.05} ior={1.5} metalness={0} transparent envMapIntensity={1.4} />
            </mesh>
          )
        }
        // Baseboard only on solid pieces that reach the floor — skips openings and door lintels.
        const base = p.y0 < 0.01 && (
          <mesh
            key={`b${i}`}
            position={[wall.start[0] + ux * p.cx, BASEBOARD_H / 2, -(wall.start[1] + uy * p.cx)]}
            rotation={[0, rotY, 0]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[p.width, BASEBOARD_H, WALL_THICKNESS + 0.02]} />
            <meshStandardMaterial color={baseColor} roughness={0.55} metalness={0} />
          </mesh>
        )
        return (
          <group key={i}>
            <TexturedBox size={[p.width + 0.01, p.y1 - p.y0, WALL_THICKNESS]} position={pos} rotY={rotY} material={wall.material} glow={glow} outline={selected} events={events} uvOrigin={[p.cx - p.width / 2, p.y0]} uvSeed={wall.id} />
            {base}
          </group>
        )
      })}
      {openings
        .filter((o) => o.wallId === wall.id)
        .map((o) => (
          <OpeningFrame key={`f${o.id}`} opening={o} wallLen={L} ux={ux} uy={uy} sx={wall.start[0]} sy={wall.start[1]} rotY={rotY} wallHeight={wall.height} />
        ))}
      <Cornice wall={wall} thickness={WALL_THICKNESS} />
      {/* Poché cap — architectural section convention: the CUT face of a wall reads dark
          and deliberate (like ink poché on a section drawing), not raw glowing plaster.
          This is what makes the ceiling-less dollhouse read as a drawing, not a foam model.
          Hidden from below by the ceiling planes in walk mode; visible only from above. */}
      <mesh position={[mx + 0, wall.height + 0.011, -my]} rotation={[0, rotY, 0]}>
        <boxGeometry args={[L + 0.012, 0.022, WALL_THICKNESS + 0.012]} />
        <meshStandardMaterial color="#39362F" roughness={0.85} metalness={0} />
      </mesh>
      {(hovered || selected) && label && <HoverLabel text={label} datum={`${L.toFixed(1)} m`} position={[mx, wall.height + 0.4, -my]} />}
    </group>
  )
})

// ~6 segments/metre — enough for plank/grout displacement to read at normal viewing angles
// without blowing up vertex count (a 5x6m room = 30x36 = 1080 quads, well within budget).
const FLOOR_SEGS_PER_METRE = 6

const Floor = memo(function Floor({ zone, label, hovered, selected, onHover, onSelect }: {
  zone: ZoneNode; label: string | null; hovered: boolean; selected: boolean
  onHover: (id: string | null) => void; onSelect: (s: { kind: 'zone'; id: string }) => void
}) {
  const xs = zone.polygon.map((p) => p[0])
  const ys = zone.polygon.map((p) => p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  const w = maxX - minX, h = maxY - minY
  const pbr = useRenderSettings((s) => s.texturePbr)
  const kind = materialKind(zone.floorMaterial.name)
  const { maps, tile, dispScale } = useStableMaps(zone.floorMaterial.name, zone.floorMaterial.color, pbr)
  // Subdivide for displacement only when a disp map is active — flat geometry otherwise.
  const shape = useRoomShape(zone.polygon, tile, seed01(zone.id), seed01(zone.id + 'v'))
  const segs = dispScale > 0 && !shape ? FLOOR_SEGS_PER_METRE : 0
  const plane = useTiledPlane(w, h, tile, segs, seed01(zone.id), seed01(zone.id + 'v'))
  const geo = shape ?? plane
  // Selection reads as a crisp outline (below); no emissive glow. Hover reads as the callout.
  const glow = 0
  // True room area (shoelace over the polygon, not the bbox) — the datum on the floor callout,
  // and the same figure that prices the finish per m² downstream.
  const area = Math.abs(zone.polygon.reduce((sum, [x, y], i) => {
    const [nx, ny] = zone.polygon[(i + 1) % zone.polygon.length]
    return sum + (x * ny - nx * y)
  }, 0)) / 2
  return (
    <mesh
      geometry={geo}
      position={[(minX + maxX) / 2, FLOOR_Y, -(minY + maxY) / 2]}
      rotation={[-Math.PI / 2, 0, 0]}
      receiveShadow
      onPointerOver={(e) => { e.stopPropagation(); onHover(zone.id) }}
      onPointerOut={(e) => { e.stopPropagation(); onHover(null) }}
      onClick={(e) => { e.stopPropagation(); onSelect({ kind: 'zone', id: zone.id }) }}
    >
      <meshPhysicalMaterial
        map={maps.map}
        color={tintColor(maps, zone.floorMaterial.color)}
        normalMap={maps.normalMap}
        roughnessMap={maps.roughnessMap}
        aoMap={maps.aoMap}
        displacementMap={maps.displacementMap}
        displacementScale={shape ? 0 : dispScale}
        displacementBias={shape ? 0 : -dispScale * 0.5}
        normalScale={normalScaleByKind[kind]}
        emissive={HIGHLIGHT}
        emissiveIntensity={glow}
        onBeforeCompile={antiTileOnBeforeCompile}
        {...pbrByKind[kind]}
      />
      {selected && <Edges color={HIGHLIGHT} lineWidth={2} />}
      {(hovered || selected) && label && <HoverLabel text={label} datum={`${area.toFixed(1)} m²`} position={[0, 0, 0.6]} />}
    </mesh>
  )
})

/** One ceiling plane per zone at ceiling height, white-plaster finish facing down. Casts no
 *  shadow (a sun-lit ceiling would turn every room into a cave); receives shadow so lamps read.
 *  Visibility is derived from the camera, not a toggle — see Ceilings. */
function CeilingPlane({ zone, height }: { zone: ZoneNode; height: number }) {
  const xs = zone.polygon.map((p) => p[0])
  const ys = zone.polygon.map((p) => p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  const w = maxX - minX, h = maxY - minY
  const pbr = useRenderSettings((s) => s.texturePbr)
  const color = zone.ceiling?.color ?? CEILING_DEFAULT
  const name = zone.ceiling?.name ?? 'white plaster'
  const { maps, tile } = useStableMaps(name, color, pbr)
  const shape = useRoomShape(zone.polygon, tile, seed01(zone.id + 'c'), seed01(zone.id + 'cv'), true)
  const plane = useTiledPlane(w, h, tile, 0, seed01(zone.id + 'c'), seed01(zone.id + 'cv'))
  const geo = shape ?? plane
  return (
    <mesh geometry={geo} position={[(minX + maxX) / 2, height, -(minY + maxY) / 2]} rotation={[Math.PI / 2, 0, 0]} receiveShadow>
      <meshPhysicalMaterial
        map={maps.map}
        color={tintColor(maps, color)}
        normalMap={maps.normalMap}
        roughnessMap={maps.roughnessMap}
        aoMap={maps.aoMap}
        normalScale={normalScaleByKind.plaster}
        side={THREE.DoubleSide}
        transparent
        {...pbrByKind.plaster}
      />
    </mesh>
  )
}

/** The "open game box" fix: ceilings that vanish for the top-down dollhouse read and reappear
 *  when you drop in. Visibility is auto — as the camera rises through the ceiling it fades out
 *  over FADE_BAND metres (no snap, no toggle): fully solid from inside/low-orbit, gone from
 *  above. Only opacity is mutated per frame (a uniform — no shader recompile). */
function Ceilings({ zones, height }: { zones: ZoneNode[]; height: number }) {
  const group = useRef<THREE.Group>(null)
  const lastOpacity = useRef(-1)
  const FADE_BAND = 0.6
  useFrame(({ camera }) => {
    const g = group.current
    if (!g) return
    const t = (camera.position.y - height) / FADE_BAND // 0 at ceiling, 1 a band above
    const opacity = 1 - Math.min(1, Math.max(0, t))
    g.visible = opacity > 0.001
    // Opacity is clamped, so outside the fade band it's a constant 0 or 1 — skip the
    // per-frame traversal entirely except while the camera is actually crossing the band.
    if (opacity === lastOpacity.current) return
    lastOpacity.current = opacity
    if (!g.visible) return
    g.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined
      if (m && 'opacity' in m) (m as THREE.MeshPhysicalMaterial).opacity = opacity
    })
  })
  // Outdoor zones (gardens) are open to the sky — no ceiling plane, no ceiling light.
  const roofed = zones.filter((z) => !isOutdoorZone(z))
  return (
    <group ref={group}>
      {roofed.map((z) => <CeilingPlane key={z.id} zone={z} height={height} />)}
      {roofed.map((z) => <CeilingFixture key={`cf${z.id}`} zone={z} height={height} />)}
    </group>
  )
}

/** Placeholder box: same shape as the old Item. Used as the Suspense / error fallback so
 *  the scene never goes blank if a GLB is missing or fails to decode. */
function ItemBox({ item, glow = 0, events }: { item: ItemNode; glow?: number; events?: PointerEvts }) {
  const { width, depth, height } = item.dimensions
  const material: Material = { name: 'upholstery fabric', color: item.color ?? '#B5966D' }
  return (
    <TexturedBox
      size={[width, height, depth]}
      position={[item.position[0], FLOOR_Y + (item.elevation ?? 0) + height / 2, -item.position[1]]}
      rotY={yawToThree(item.rotation)}
      material={material}
      glow={glow}
      events={events}
    />
  )
}

/** Tiny error boundary so a single bad GLB doesn't tank the whole canvas — it falls back
 *  to the placeholder box and logs once. */
class GLBErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(err: unknown) { console.warn('[GLB] failed to load asset:', err) }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

/** Renders a cataloged GLB, scaled uniformly so its longest dimension matches the catalog's
 *  longest dimension, grounded so its lowest vertex sits on y=0, and oriented by combining
 *  the scene-requested rotation with any per-asset corrective offset (Sketchfab GLBs face
 *  arbitrary axes; the offset lives in the catalog so we author once and reason once). */
function GLBMesh({ item, glbUrl, rotationOffsetY, liftY, events }: { item: ItemNode; glbUrl: string; rotationOffsetY: number; liftY: number; events?: PointerEvts }) {
  // `true` enables the Draco decoder — the R2/CDN GLBs are Draco-compressed (~85% smaller);
  // uncompressed local GLBs (dev) still load unchanged since the decoder only runs on
  // Draco-compressed meshes.
  const { scene: gltfScene } = useGLTF(glbUrl, true) as unknown as { scene: THREE.Group }

  // Clone once per (asset, item) so each placement is independent (rotation, material edits…).
  const { prepared, footprint } = useMemo(() => {
    const cloned = gltfScene.clone(true)

    // GLBs ship at arbitrary unit scales AND arbitrary proportions (Sketchfab authors,
    // SAM 3D extractions) — scale each axis independently so the rendered bbox equals the
    // catalog dimensions exactly. Catalog dims are authoritative: they're what placement,
    // collision, waypoints, and the BOM already reason about, so the mesh must match them,
    // not the other way round. Scale lives on this inner group (inside the item's yaw), so
    // it acts in mesh axes; a 90°/270° per-asset offset swaps which of width/depth lands on
    // mesh X vs Z (same convention as the footprint below). Diagonal offsets (e.g. 225°)
    // have no axis mapping, so they keep the old uniform longest-to-longest scale.
    const bbox = new THREE.Box3().setFromObject(cloned)
    const size = new THREE.Vector3()
    bbox.getSize(size)
    const center = new THREE.Vector3()
    bbox.getCenter(center)
    const cardinal = Math.abs(Math.sin((rotationOffsetY * 2 * Math.PI) / 180)) < 1e-6
    const swapAxes = Math.abs(Math.sin((rotationOffsetY * Math.PI) / 180)) > Math.SQRT1_2
    let kx: number, ky: number, kz: number
    if (cardinal) {
      kx = (swapAxes ? item.dimensions.depth : item.dimensions.width) / (size.x || 1)
      ky = item.dimensions.height / (size.y || 1)
      kz = (swapAxes ? item.dimensions.width : item.dimensions.depth) / (size.z || 1)
    } else {
      const targetMax = Math.max(item.dimensions.width, item.dimensions.depth, item.dimensions.height)
      kx = ky = kz = targetMax / (Math.max(size.x, size.y, size.z) || 1)
    }

    cloned.scale.set(kx, ky, kz)
    // Recenter the footprint on the group origin so the asset sits where placement put it
    // (many GLBs author their origin at a corner, not the centroid). X/Z are centered; Y is
    // dropped so the feet rest on the floor (bbox.min.y -> 0) rather than centered.
    cloned.position.x = -center.x * kx
    cloned.position.z = -center.z * kz
    cloned.position.y = -bbox.min.y * ky

    cloned.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) {
        mesh.castShadow = true
        mesh.receiveShadow = true
        // Quality pass over the GLB's own materials: coherent env reflections (Sketchfab
        // exports vary wildly) and full anisotropy so textures stay crisp at grazing angles.
        // Materials are shared across clones — the tweak is uniform and idempotent, so
        // mutating the shared instance is fine.
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial
          if (std.isMeshStandardMaterial) {
            std.envMapIntensity = 0.7
            for (const t of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap]) {
              if (t) t.anisotropy = 16
            }
          }
        }
      }
    })

    // True rendered footprint in scene metres, expressed in the placement convention
    // (width = along-wall at rotation 0, depth = into-room). With per-axis scaling this
    // equals the catalog dims exactly; the uniform (diagonal-offset) path can still drift,
    // and collision reads the real value from here either way.
    const footprint = {
      width: (swapAxes ? size.z * kz : size.x * kx),
      depth: (swapAxes ? size.x * kx : size.z * kz),
      height: size.y * ky,
    }
    return { prepared: cloned, footprint }
  }, [gltfScene, item.dimensions.width, item.dimensions.depth, item.dimensions.height, rotationOffsetY])

  // Record the measured footprint so collision uses the real rendered size (see asset-metrics).
  useEffect(() => { setMeasuredFootprint(item.assetKey, footprint) }, [item.assetKey, footprint])

  return (
    <group
      position={[item.position[0], FLOOR_Y + (item.elevation ?? 0) + liftY, -item.position[1]]}
      rotation={[0, yawToThree(item.rotation, rotationOffsetY), 0]}
      {...events}
    >
      <primitive object={prepared} />
    </group>
  )
}

/** Look up the asset by exact key, or fall back to the first asset whose category matches
 *  the key's leading segment (e.g. "sofa.unknown_foo" -> any "sofa"). Catches model-emitted
 *  keys that don't exist verbatim in the catalog. */
// Warn/inform at most once per key — this runs per item on every render, and a synchronous
// console call per furniture piece per frame is real jank (DevTools open makes it far worse).
const loggedAssetKeys = new Set<string>()
function resolveAssetForItem(assetKey: string) {
  const exact = getAsset(assetKey)
  if (exact) return exact
  const category = assetKey.split('.')[0]
  const fallback = allAssets().find((a) => a.category === category)
  if (!loggedAssetKeys.has(assetKey)) {
    loggedAssetKeys.add(assetKey)
    if (!fallback) {
      console.warn(`[asset] no GLB for "${assetKey}" — catalog has ${allAssets().length} entries. Categories:`, allAssets().map((a) => a.category))
    } else {
      console.info(`[asset] "${assetKey}" not in catalog, falling back to "${fallback.key}"`)
    }
  }
  return fallback
}

// memo: the heaviest node (GLB clone + primitive). Unchanged items keep their reference across
// an edit, so this skips re-reconciling every piece of furniture when only one moved.
const Item = memo(function Item({ item, hovered, selected, onHover, onSelect }: {
  item: ItemNode; hovered: boolean; selected: boolean
  onHover: (id: string | null) => void; onSelect: (s: { kind: 'item'; id: string }) => void
}) {
  const asset = resolveAssetForItem(item.assetKey)
  const glbUrl = asset?.glb_url
  const label = asset?.name ?? item.assetKey
  const events: PointerEvts = {
    onPointerOver: (e) => { e.stopPropagation(); onHover(item.id) },
    onPointerOut: (e) => { e.stopPropagation(); onHover(null) },
    onClick: (e) => { e.stopPropagation(); onSelect({ kind: 'item', id: item.id }) },
  }
  // Furniture selection cue is the floor SelectionRing (below), not emissive glow.
  const glow = 0
  const { width, depth, height } = item.dimensions

  const body = isCabinetItem(item.assetKey) ? (
    <CabinetUnit item={item} events={events} />
  ) : glbUrl ? (
    <GLBErrorBoundary fallback={<ItemBox item={item} glow={glow} events={events} />}>
      <Suspense fallback={<ItemBox item={item} glow={glow} events={events} />}>
        <GLBMesh item={item} glbUrl={glbUrl} rotationOffsetY={asset?.transform?.rotationY ?? 0} liftY={(asset?.transform?.liftY ?? 0) + (asset?.category === 'rug' ? RUG_LIFT : 0)} events={events} />
      </Suspense>
    </GLBErrorBoundary>
  ) : (
    <ItemBox item={item} glow={glow} events={events} />
  )

  return (
    <group>
      {body}
      {(hovered || selected) && (
        <SelectionRing position={[item.position[0], FLOOR_Y + 0.01, -item.position[1]]} radius={Math.max(width, depth) * 0.62} strong={selected} />
      )}
      {(hovered || selected) && <HoverLabel text={label} datum={`${width.toFixed(1)}×${depth.toFixed(1)} m`} position={[item.position[0], height + 0.35, -item.position[1]]} />}
    </group>
  )
})

/** Flat accent ring drawn on the floor under a hovered/selected item — the GLB's own
 *  materials can't take the emissive glow the boxes do, so this gives furniture a consistent
 *  selection cue without traversing and mutating cloned meshes. */
function SelectionRing({ position, radius, strong }: { position: [number, number, number]; radius: number; strong: boolean }) {
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[radius * 0.92, radius, 48]} />
      <meshBasicMaterial color={HIGHLIGHT} transparent opacity={strong ? 0.9 : 0.45} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  )
}

/** A measured callout — the workspace signature. Anchored at the surface with a small dot, a
 *  hairline leader rises to a quiet card naming the element (sentence case) and its real datum
 *  in the drafting-mono face (wall run, room area, furniture footprint). Screen-constant size (no
 *  distanceFactor) so it reads like a dimension annotation on a drawing rather than a tooltip. */
function HoverLabel({ text, datum, position }: { text: string; datum?: string; position: [number, number, number] }) {
  const name = text.charAt(0).toUpperCase() + text.slice(1).toLowerCase()
  return (
    <Html position={position} zIndexRange={[100, 0]} style={{ pointerEvents: 'none' }}>
      <div className="relative">
        {/* anchor dot at the exact surface point */}
        <span className="absolute block h-1.5 w-1.5 rounded-full bg-gold" style={{ left: -3, top: -3 }} />
        {/* hairline leader rising from the dot */}
        <span className="absolute w-px bg-gradient-to-t from-gold to-gold/20" style={{ left: 0, top: -34, height: 34 }} />
        {/* label card, centred on the leader, sitting above it */}
        <div className="absolute" style={{ left: 0, top: -34, transform: 'translate(-50%, -100%)' }}>
          <div className="flex items-baseline gap-2 whitespace-nowrap rounded-md bg-black/80 px-2 py-1 ring-1 ring-white/15 backdrop-blur">
            <span className="text-[11px] font-medium tracking-tight text-white/90">{name}</span>
            {datum && <span className="font-data text-[10px] leading-none text-gold">{datum}</span>}
          </div>
        </div>
      </div>
    </Html>
  )
}

/** Construction-intent markup (W7) — the buildable overlay. A point annotation is a small
 *  emissive puck at its scene position (at mounting height for wall-mounted kinds) with a
 *  screen-constant chip naming it; a wall removal is a translucent red slab over the wall
 *  it deletes, hatched with a red outline. Not photoreal — this is a drawing layer on top of
 *  the render, toggleable, so it never pollutes the finished look. */
function AnnotationMarker({ ann, ceilingHeight }: { ann: AnnotationNode; ceilingHeight: number }) {
  const meta = ANNOTATION_META[ann.kind]
  const [x, y] = ann.position
  // Mounting height: wall-mounted kinds use their metadata height; ceiling points (lights)
  // ride the ceiling; floor points (drains) sit just above the floor.
  const up = ann.height != null ? ann.height : ann.kind === 'light_point' ? ceilingHeight - 0.05 : 0.04
  const pos: [number, number, number] = [x, up, -y]
  const label = meta.label + (ann.note ? ` · ${ann.note}` : '')

  return (
    <group>
      <mesh position={pos}>
        <sphereGeometry args={[0.09, 16, 16]} />
        <meshStandardMaterial color={meta.color} emissive={meta.color} emissiveIntensity={0.6} roughness={0.4} metalness={0} />
      </mesh>
      {/* stem to the floor so the point reads in plan even at a shallow camera angle */}
      <mesh position={[x, up / 2, -y]}>
        <cylinderGeometry args={[0.008, 0.008, up, 6]} />
        <meshBasicMaterial color={meta.color} transparent opacity={0.5} />
      </mesh>
      <Html position={pos} zIndexRange={[100, 0]} style={{ pointerEvents: 'none' }} center>
        <div className="translate-y-[-18px] whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-medium tracking-tight text-white ring-1 ring-white/20 backdrop-blur"
             style={{ backgroundColor: meta.color + 'E6' }}>
          {label}{meta.structural ? ' ⚠' : ''}
        </div>
      </Html>
    </group>
  )
}

/** The red slab over a wall flagged for removal. */
function WallRemovalMarker({ ann, wall }: { ann: AnnotationNode; wall: WallNode }) {
  const dx = wall.end[0] - wall.start[0], dy = wall.end[1] - wall.start[1]
  const L = Math.hypot(dx, dy) || 1
  const rotY = Math.atan2(dy, dx)
  const mx = (wall.start[0] + wall.end[0]) / 2
  const my = (wall.start[1] + wall.end[1]) / 2
  const pos: [number, number, number] = [mx, wall.height / 2, -my]
  const label = 'Remove wall' + (ann.note ? ` · ${ann.note}` : '')
  return (
    <group>
      <mesh position={pos} rotation={[0, rotY, 0]}>
        <boxGeometry args={[L, wall.height, WALL_THICKNESS + 0.08]} />
        <meshBasicMaterial color="#D64545" transparent opacity={0.28} depthWrite={false} />
        <Edges color="#D64545" />
      </mesh>
      <Html position={[mx, wall.height + 0.12, -my]} zIndexRange={[100, 0]} style={{ pointerEvents: 'none' }} center>
        <div className="whitespace-nowrap rounded-md bg-[#D64545]/90 px-2 py-0.5 text-[10px] font-medium tracking-tight text-white ring-1 ring-white/20 backdrop-blur">
          {label} ⚠
        </div>
      </Html>
    </group>
  )
}

/** The whole markup layer — one marker per annotation, gated on the toggle. */
function MarkupLayer({ scene, ceilingHeight }: { scene: Scene; ceilingHeight: number }) {
  const show = useMarkupLayer((s) => s.show)
  const anns = scene.annotations ?? []
  if (!show || !anns.length) return null
  return (
    <group>
      {anns.map((ann) => {
        if (ann.kind === 'remove_wall') {
          const wall = scene.walls.find((w) => w.id === ann.wallId)
          return wall ? <WallRemovalMarker key={ann.id} ann={ann} wall={wall} /> : null
        }
        return <AnnotationMarker key={ann.id} ann={ann} ceilingHeight={ceilingHeight} />
      })}
    </group>
  )
}

/** Overlay chip to toggle the construction-markup layer — only shown once the scene has
 *  annotations, so it never adds chrome to a plain furnished scene. */
function MarkupToggle({ scene }: { scene: Scene }) {
  const show = useMarkupLayer((s) => s.show)
  const toggle = useMarkupLayer((s) => s.toggle)
  const count = (scene.annotations ?? []).length
  if (!count) return null
  return (
    <button
      onClick={toggle}
      title="Toggle the construction markup layer"
      className={`absolute left-3 top-3 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium ring-1 backdrop-blur transition-colors ${
        show ? 'bg-black/70 text-white ring-white/20' : 'bg-black/40 text-white/60 ring-white/10'
      }`}
    >
      <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: show ? '#D64545' : '#8A867E' }} />
      Markup · {count}
    </button>
  )
}

/** CC0 Poly Haven HDRIs (2K) for real image-based lighting — believable glass/marble/wood
 *  reflections. Chosen per lighting mood; see pickHdri. */
const HDRI = {
  studio: '/hdri/studio_small_09_2k.hdr', // soft neutral studio — default/soft_diffuse
  daylight: '/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr', // bright neutral daylight — midday
  warm: '/hdri/brown_photostudio_02_2k.hdr', // warm interior — golden hour / evening
} as const

/** Warmth is realized by HDRI selection (real env map per mood) rather than tinting one map;
 *  the colored directional sun (L.sunColor) still carries golden-hour warmth on top. */
function pickHdri(preset: LightingPreset, hour: number | null | undefined): string {
  if (hour != null) return hour < 7 || hour >= 18 ? HDRI.warm : HDRI.daylight
  switch (preset) {
    case 'golden_hour':
    case 'evening':
      return HDRI.warm
    case 'midday':
      return HDRI.daylight
    default:
      return HDRI.studio
  }
}

/** Flip to false to fall back to the synthetic Lightformer rig if an HDRI regresses a preset. */
const USE_HDRI = true

/** IBL for the scene. HDRI path = real environment reflections (no background — the dark
 *  studio backdrop is kept so the orbit dollhouse read survives). */
function StudioEnvironment({ intensity, color, file }: { intensity: number; color: string; file: string }) {
  if (!USE_HDRI) {
    return (
      <Environment resolution={512} environmentIntensity={intensity}>
        <color attach="background" args={['#15171a']} />
        <Lightformer form="rect" intensity={2} color={color} position={[0, 8, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[20, 20, 1]} />
        <Lightformer form="rect" intensity={1.2} color="#ffffff" position={[10, 4, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[12, 8, 1]} />
        <Lightformer form="rect" intensity={1.0} color="#cfe0ff" position={[-10, 4, 0]} rotation={[0, Math.PI / 2, 0]} scale={[12, 8, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#ffffff" position={[0, 4, 12]} rotation={[0, Math.PI, 0]} scale={[14, 8, 1]} />
      </Environment>
    )
  }
  return (
    <Environment
      files={file}
      resolution={512}
      environmentIntensity={intensity}
      background
      backgroundBlurriness={0.38}
      backgroundIntensity={0.55}
    />
  )
}

/** Ground the unit in an environment: a large soft-toned disc under the floorplate that
 *  catches the building's sun shadow. Kills the floating-in-a-void read; the blurred HDRI
 *  background provides the horizon above it. */
function GroundPlane({ cx, cy, span }: { cx: number; cy: number; span: number }) {
  return (
    <mesh position={[cx, -0.02, -cy]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <circleGeometry args={[span * 5, 48]} />
      <meshStandardMaterial color="#7e786e" roughness={0.95} metalness={0} envMapIntensity={0.35} />
    </mesh>
  )
}

/** Publishes a capture of the composited frame to the render seam (see capture.ts). Lives
 *  inside the Canvas purely to reach `gl`; renders nothing. `toBlob` reads the last frame
 *  the compositor drew — post included — which is why the context asks for
 *  `preserveDrawingBuffer`. JPEG at 0.92: the image model sees no difference and the
 *  upload stays a few hundred KB instead of several MB. */
function CaptureBridge() {
  const gl = useThree((s) => s.gl)
  const advance = useThree((s) => s.advance)
  const frameloop = useThree((s) => s.frameloop)
  useEffect(() => {
    const fn = () => {
      // Under another stage tab the loop is parked ('never'), so the buffer still holds
      // whatever was drawn before the scene last changed. Step one frame first, or the
      // render would be of a room that no longer exists.
      if (frameloop === 'never') advance(performance.now())
      return new Promise<Blob | null>((resolve) => {
        gl.domElement.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
      })
    }
    registerCapture(fn)
    return () => clearCapture(fn)
  }, [gl, advance, frameloop])
  return <CameraProbe />
}


/** Publishes the camera's scene-space position (world Z = -sceneY) so code outside the
 *  Canvas can ask which room the view is standing in — the render seam uses it to serve the
 *  pinned frame for THIS room rather than the next one in a list. */
function CameraProbe() {
  const camera = useThree((s) => s.camera)
  useEffect(() => {
    const fn = (): [number, number] => [camera.position.x, -camera.position.z]
    registerCameraProbe(fn)
    return () => clearCameraProbe(fn)
  }, [camera])
  return null
}

/** Hold a value steady until it has stopped changing for `ms`. Used to keep expensive
 *  re-bakes off the per-pointer-move path during a drag. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return settled
}

/** Shadow maps re-render the whole casting scene every frame by default. Nothing here needs
 *  that: the sun is fixed, the shadow camera is fixed (it does not track the view), and the
 *  geometry only moves when the scene is edited — so orbiting a settled room was re-rendering
 *  every GLB into a 2048² map for no change at all.
 *
 *  autoUpdate follows the loader instead: on while assets are still streaming in, so shadows
 *  appear as meshes do, then off with one final refresh, and a manual refresh per edit. */
function ShadowScheduler({ version }: { version: number }) {
  // The renderer is read imperatively from the r3f store rather than via useThree: this
  // deliberately MUTATES renderer state, which is exactly what the immutability lint rule
  // forbids doing to a hook's return value.
  const store = useStore()
  const { active } = useProgress()
  useEffect(() => {
    const { gl } = store.getState()
    gl.shadowMap.autoUpdate = active
    gl.shadowMap.needsUpdate = true
  }, [store, active, version])
  return null
}

/** Invisible ground catcher, live only while the asset picker has something armed. Clicking
 *  it drops that asset at the clicked point. It sits just above the floor and spans well past
 *  the floorplate so a click near a wall still lands, and it unmounts when nothing is armed so
 *  it can never intercept normal selection clicks. */
function PlacementPlane({ cx, cy, span }: { cx: number; cy: number; span: number }) {
  const armed = usePlacePicker((s) => s.armed)
  if (!armed) return null
  return (
    <mesh
      position={[cx, 0.006, -cy]}
      rotation={[-Math.PI / 2, 0, 0]}
      onClick={(e: { stopPropagation: () => void; point: THREE.Vector3 }) => {
        e.stopPropagation()
        // World Z is -sceneY (see the module header), so invert on the way back into IR space.
        dropArmedAt([e.point.x, -e.point.z])
      }}
    >
      <planeGeometry args={[span * 3, span * 3]} />
      {/* Faintly tinted rather than fully invisible: while this plane is up it swallows every
          click in the viewport, and a mode that silently eats input is indistinguishable from
          a frozen app. */}
      <meshBasicMaterial transparent opacity={0.06} color="#B5966D" depthWrite={false} />
    </mesh>
  )
}

/** Bottom-centre view chips: Orbit · Walk · named views. Named views glide (focus request) rather
 *  than jump-cut; view waypoints are scene-space so convert Z = -sceneY for the world pose. */
function ViewChips({ reg }: { reg: WaypointRegistry }) {
  const mode = useCameraRig((s) => s.mode)
  const setMode = useCameraRig((s) => s.setMode)
  const requestFocus = useCameraRig((s) => s.requestFocus)
  const views = Object.entries(reg.views)
  const chip = (active: boolean) =>
    `shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[11.5px] capitalize transition-colors ${active ? 'bg-ink text-white' : 'text-ink-soft hover:bg-inset hover:text-ink'}`
  const label = (key: string) => key.replace(/^view:/, '').replace(/_/g, ' ').replace('3q', 'three-quarter')
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-3">
      <div className="pointer-events-auto flex max-w-full items-center overflow-x-auto gap-1 rounded-full border border-hairline bg-panel/95 p-1 shadow-md backdrop-blur">
        <button className={chip(mode === 'orbit')} onClick={() => setMode('orbit')}>Orbit</button>
        <button className={chip(mode === 'firstperson')} onClick={() => setMode('firstperson')}>Walk</button>
        {views.length > 0 && <span className="mx-0.5 h-4 w-px bg-hairline" />}
        {views.map(([key, v]) => (
          <button
            key={key}
            className={chip(false)}
            title={v.description}
            onClick={() => requestFocus({ position: [v.position[0], v.position[1], -v.position[2]], target: [v.target[0], v.target[1], -v.target[2]] })}
          >
            {label(key)}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Viewport-scoped error boundary. A transient asset failure inside the Canvas (a raced HDRI
 *  fetch during a StrictMode/remount, a momentarily-unreachable GLB) used to throw to the ROOT
 *  boundary and white-screen the whole app. Here it stays scoped to the viewport: remount the
 *  Canvas a few times (each retry re-attempts the load), and only after that give a quiet retry
 *  card — the rest of the app (chat, bill, tabs) never goes down with it. */
class CanvasErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean; tries: number; key: number }> {
  state = { failed: false, tries: 0, key: 0 }
  private timer?: ReturnType<typeof setTimeout>
  static getDerivedStateFromError(): Partial<{ failed: boolean }> { return { failed: true } }
  componentDidCatch(err: Error) {
    console.warn('[viewport] canvas error — recovering:', err?.message)
    if (this.state.tries < 3) {
      this.timer = setTimeout(() => this.setState((s) => ({ failed: false, tries: s.tries + 1, key: s.key + 1 })), 450)
    }
  }
  componentWillUnmount() { clearTimeout(this.timer) }
  render() {
    if (this.state.failed && this.state.tries >= 3) {
      return (
        <div className="absolute inset-0 z-30 grid place-items-center bg-ground">
          <div className="text-center">
            <div className="text-[14px] font-medium text-ink">The viewport hit a snag</div>
            <p className="mx-auto mt-1.5 max-w-[280px] text-[12.5px] text-mute">A 3D asset failed to load. Your work is saved.</p>
            <button
              onClick={() => this.setState({ failed: false, tries: 0, key: this.state.key + 1 })}
              className="mt-3 rounded-lg bg-brass px-4 py-1.5 text-[12.5px] font-semibold text-white transition-opacity hover:opacity-90"
            >Reload viewport</button>
          </div>
        </div>
      )
    }
    // While a retry is scheduled, hold on the ground colour (the loader overlay covers it too).
    if (this.state.failed) return <div className="absolute inset-0 z-30 bg-ground" />
    return <div key={this.state.key} className="h-full w-full">{this.props.children}</div>
  }
}

/** Loading gate — an opaque, on-brand cover over the viewport that lifts only once the scene's
 *  assets (HDRI, textures, GLBs) have finished loading and a beat has passed, so the user sees a
 *  settled, snappy room instead of watching it assemble. Only the INITIAL load is gated; later
 *  per-item adds resolve behind their own placeholder box, so this never flashes mid-session.
 *  `useProgress` reads drei's global loader store, so it works here outside the Canvas. */
function ViewportLoader() {
  const { active, progress } = useProgress()
  const started = useRef(false)
  const [fading, setFading] = useState(false)
  const [gone, setGone] = useState(false)

  useEffect(() => {
    if (gone) return
    if (active) started.current = true
    // Reveal once a real load has finished (or, as a safety net, after a grace period even if
    // nothing reported progress — an empty scene must not stay covered forever).
    const finished = started.current && !active
    const t = setTimeout(() => setFading(true), finished ? 300 : 5000)
    return () => clearTimeout(t)
  }, [active, gone])

  useEffect(() => {
    if (!fading) return
    const t = setTimeout(() => setGone(true), 520)
    return () => clearTimeout(t)
  }, [fading])

  if (gone) return null
  const pct = Math.min(100, Math.round(progress))
  return (
    <div
      className={`pointer-events-none absolute inset-0 z-20 grid place-items-center bg-ground transition-opacity duration-500 ${fading ? 'opacity-0' : 'opacity-100'}`}
      aria-hidden={fading}
    >
      <div className="flex flex-col items-center gap-4">
        <div className="text-[19px] font-semibold tracking-tight text-ink">Wright</div>
        <div className="h-[3px] w-[168px] overflow-hidden rounded-full bg-inset">
          <div className="h-full rounded-full bg-brass transition-[width] duration-300 ease-out" style={{ width: `${Math.max(8, pct)}%` }} />
        </div>
        <div className="font-data text-[11px] tracking-wide text-mute">Preparing your space…</div>
      </div>
    </div>
  )
}

export default function SceneCanvas({ active = true }: { active?: boolean }) {
  const scene = useScene((s) => s.scene)
  const pathTracing = usePathTrace((s) => s.tracing)
  // Only mount (and therefore lazy-load) the tracer when a dev has explicitly enabled it.
  const pathTraceEnabled = usePathTrace((s) => s.enabled)
  // Walk mode drives the camera every frame (look, glides, ground indicator) and the tracer
  // needs continuous frames to detect stillness — both force an always-on loop. Orbit does no
  // per-frame work, so it runs on demand: the GPU sleeps at rest and only paints on an edit or
  // a camera interaction. This is the single biggest idle-cost win (idle draws → ~0).
  const camMode = useCameraRig((s) => s.mode)
  // Adaptive resolution: step down to 1× when the GPU can't hold frame rate, back up when it
  // recovers. The biggest lever on weak/integrated GPUs, invisible on strong ones.
  const [dpr, setDpr] = useState(1.5)
  const selection = useSelection((s) => s.selection)
  const select = useSelection((s) => s.select)
  const clear = useSelection((s) => s.clear)
  // A gizmo drop fires a click on the same pointer-up; ignore selection changes for a beat after
  // a drag so the drop doesn't re-select the floor/wall behind the item (or clear on empty space).
  const afterDrag = () => performance.now() - useCameraRig.getState().dragEndAt < 250
  // Stable identity so the memo'd node components (Item/Wall/Floor) don't re-render every edit
  // just because this callback was re-created. `select` is a stable store action.
  const guardedSelect = useCallback((s: Parameters<typeof select>[0]) => {
    if (performance.now() - useCameraRig.getState().dragEndAt >= 250) select(s)
  }, [select])
  const [hovered, setHovered] = useState<string | null>(null)

  // Warm only the GLBs the scene actually places. Preloading the whole library (240 MB of
  // texture sets + 130 MB of GLBs, ~2 GB decoded) froze the app for seconds after first paint;
  // everything else already loads on demand behind a placeholder (useStableMaps / Suspense box).
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 200))
    idle(() => {
      for (const it of useScene.getState().scene.items) {
        const a = resolveAssetForItem(it.assetKey)
        if (a?.glb_url) useGLTF.preload(a.glb_url, true)
      }
    })
  }, [])

  // Monotonic scene-version — remount key for effects that should re-bake once per edit.
  // (Skipped numbers under StrictMode double-invoke are fine; only uniqueness matters.)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- scene identity IS the trigger
  const sceneVersion = useMemo(() => nextSceneVersion++, [scene])

  // The SETTLED version — sceneVersion once the edits stop. Anything whose remount is
  // expensive keys off this instead. Dragging an item with the gizmo mutates the scene on
  // every pointer-move, and keying a re-baking effect off the raw version meant tearing
  // down and rebuilding its render target dozens of times a second for the whole drag.
  const settledVersion = useSettled(sceneVersion, 220)

  const reg = useMemo(() => buildWaypoints(scene), [scene])
  const wallLabels = useMemo(
    () => Object.fromEntries(scene.walls.map((w) => [w.id, prettyLabel(surfaceLabels(reg, w.id))])),
    [scene.walls, reg],
  )
  const zoneLabels = useMemo(
    () => Object.fromEntries(scene.zones.map((z) => [z.id, prettyLabel(regionLabels(reg, z.id))])),
    [scene.zones, reg],
  )

  const xs = scene.walls.flatMap((w) => [w.start[0], w.end[0]])
  const ys = scene.walls.flatMap((w) => [w.start[1], w.end[1]])
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const span = Math.max(maxX - minX, maxY - minY)
  // Stable tuple identity (changes only when the shell moves) so memo'd decor doesn't churn.
  const roomCenter = useMemo(() => [cx, cy] as [number, number], [cx, cy])
  // Default orbit pose — pulled in closer than the old span*0.9 framing (the flat read too
  // small/far). Lower and nearer so the dollhouse fills the frame on open.
  const defaultOrbitPos = useMemo(() => [cx - span * 0.62, span * 0.68, cy + span * 0.62] as [number, number, number], [cx, cy, span])
  const defaultOrbitTarget = useMemo(() => [cx, 0.8, -cy] as [number, number, number], [cx, cy])
  // Ceiling sits at the tallest wall so it caps the whole volume (rooms share a height).
  const ceilingHeight = scene.walls.length ? Math.max(...scene.walls.map((w) => w.height)) : 2.7
  // Lighting: a time-of-day hour (if set) overrides the named preset's fixed sun; then the
  // intensity multiplier scales sun + env. Both default to the original preset path untouched.
  const base = scene.timeOfDay != null ? sunForHour(scene.timeOfDay) : LIGHTING[scene.lighting]
  const k = scene.lightingIntensity ?? 1
  const L = { ...base, sun: base.sun * k, env: base.env * k }
  // A garden opens the scene to the sky: show a procedural sky dome (aligned to the sun) behind
  // the open-topped zones and through windows. Only when at least one zone is outdoor.
  const outdoor = hasOutdoor(scene.zones)

  return (
   <div className="relative h-full w-full">
    <CanvasErrorBoundary>
    <Canvas
      shadows
      dpr={dpr}
      // The canvas stays mounted under the other stage tabs (tearing it down would lose the
      // WebGL context); pausing the frameloop instead is what actually stops the GPU work —
      // visibility:hidden alone keeps rendering every rAF and starves the covering tab.
      frameloop={!active ? 'never' : camMode === 'firstperson' || pathTraceEnabled ? 'always' : 'demand'}
      camera={{ position: defaultOrbitPos, fov: 42 }}
      // preserveDrawingBuffer keeps the composited frame readable after the compositor is
      // done with it — that's what makes the Render button able to hand the image model the
      // exact frame on screen (capture.ts). Costs a little VRAM bandwidth, nothing visible.
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.15, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
      className="bg-ink"
      onPointerMissed={() => { if (!afterDrag()) clear() }}
      onCreated={({ gl, invalidate }) => {
        // Context-loss recovery. This pipeline (preserved drawing buffer, 2048² shadow map,
        // N8AO + bloom + SMAA, path-tracer module) is heavy enough that a weak/backgrounded
        // GPU can drop the WebGL context — and without preventDefault() the browser tears it
        // down for good, leaving the canvas permanently black (the "it crashed" report).
        // preventDefault() tells the browser we'll restore; three re-inits its resources on
        // 'webglcontextrestored', and we kick a frame so the scene repaints immediately.
        const canvas = gl.domElement
        const onLost = (e: Event) => { e.preventDefault(); console.warn('[webgl] context lost — attempting restore') }
        const onRestored = () => { console.info('[webgl] context restored'); invalidate() }
        canvas.addEventListener('webglcontextlost', onLost as EventListener, false)
        canvas.addEventListener('webglcontextrestored', onRestored as EventListener, false)
      }}
    >
      <CaptureBridge />
      <PlacementPlane cx={cx} cy={cy} span={span} />
      <ShadowScheduler version={settledVersion} />
      <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(1.5)} flipflops={3} onFallback={() => setDpr(1)} />
      <SoftShadows size={28} samples={10} focus={0.9} />
      {/* Suspense so the HDRI loads async without blocking the tree; a load FAILURE still throws,
          which the CanvasErrorBoundary catches and retries instead of crashing the whole app. */}
      <Suspense fallback={null}>
        <StudioEnvironment intensity={L.env} color={L.envColor} file={pickHdri(scene.lighting, scene.timeOfDay)} />
      </Suspense>
      {/* Open-air sky for gardens — a procedural dome aligned to the scene sun, drawn behind the
          open zone tops and through windows. */}
      {outdoor && <Sky distance={450000} sunPosition={L.sunPos} turbidity={5} rayleigh={1.4} mieCoefficient={0.006} mieDirectionalG={0.85} />}
      <GroundPlane cx={cx} cy={cy} span={span} />

      {/* Sun — the only shadow-caster; IBL handles fill. */}
      <directionalLight
        color={L.sunColor}
        intensity={L.sun}
        position={L.sunPos}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0002}
        shadow-camera-near={1}
        shadow-camera-far={60}
        shadow-camera-left={-span}
        shadow-camera-right={span}
        shadow-camera-top={span}
        shadow-camera-bottom={-span}
      />

      {/* Sky light through every window — the interior GI approximation. Intensity rides the
          preset's env level so golden hour stays moody and midday reads bright. */}
      {scene.openings
        .filter((o) => o.type === 'window')
        .map((o) => {
          const wall = scene.walls.find((w) => w.id === o.wallId)
          if (!wall) return null
          return <WindowLight key={`wl${o.id}`} opening={o} wall={wall} roomCenter={roomCenter} intensity={2.2 * L.env + 0.4} color={L.envColor} />
        })}

      <group>
        {scene.zones.map((z) => (
          <Floor key={z.id} zone={z} label={zoneLabels[z.id]} hovered={hovered === z.id} selected={selection?.kind === 'zone' && selection.id === z.id} onHover={setHovered} onSelect={guardedSelect} />
        ))}
        {scene.walls.map((w) => (
          <Wall key={w.id} wall={w} openings={scene.openings} label={wallLabels[w.id]} hovered={hovered === w.id} selected={selection?.kind === 'wall' && selection.id === w.id} onHover={setHovered} onSelect={guardedSelect} />
        ))}
        {scene.items.map((it) => (
          <Item key={it.id} item={it} hovered={hovered === it.id} selected={selection?.kind === 'item' && selection.id === it.id} onHover={setHovered} onSelect={guardedSelect} />
        ))}
        {/* Lamps emit. Until now they were furniture-shaped geometry and the room's only lights
            were the sun and the windows, so placing one changed nothing you could see. */}
        <FixtureLights />
        {/* Architecture dressing derived from the IR: door leaves + curtains per opening,
            sockets/switches per wall, fitted kitchen run per kitchen zone. */}
        {scene.openings.map((o) => {
          const wall = scene.walls.find((w) => w.id === o.wallId)
          if (!wall) return null
          return <OpeningDecor key={`d${o.id}`} opening={o} wall={wall} roomCenter={roomCenter} />
        })}
        {scene.walls.map((w) => (
          <WallPlates key={`wp${w.id}`} wall={w} openings={scene.openings} roomCenter={roomCenter} thickness={WALL_THICKNESS} />
        ))}
        {/* Baked kitchen run — the instant default. Steps aside for a zone the moment it holds
            real cabinet items (laid out or placed), so the two never double up. */}
        {scene.zones
          .filter((z) => z.category === 'kitchen' && !zoneHasCabinets(scene, z))
          .map((z) => (
            <Kitchenette key={`k${z.id}`} zone={z} walls={scene.walls} openings={scene.openings} />
          ))}
        <Ceilings zones={scene.zones} height={ceilingHeight} />
        {/* Construction-intent markup layer (W7) — sits above the finished render, toggleable. */}
        <MarkupLayer scene={scene} ceilingHeight={ceilingHeight} />
      </group>

      {/* Soft contact shadow grounds the whole floorplate. Re-rendered for ~1 s after each
          scene mutation (the key remounts it), then frozen — the default renders the whole
          scene from below EVERY frame, which is a full extra scene pass for a static shadow.
          A GLB that decodes slower than the budget catches up on the next edit. */}
      <ContactShadows key={settledVersion} frames={60} position={[cx, 0.01, -cy]} scale={span * 2} resolution={512} blur={2.4} opacity={0.55} far={6} />

      {/* Refine-on-rest path tracing: when the camera stops, the frame progressively
          resolves to ground-truth GI (PathTracer.tsx). The composer stands down while the
          tracer owns the frame — its priority-0 no-op hands the loop to the trace pass. */}
      {pathTraceEnabled && <Suspense fallback={null}><PathTracer sceneVersion={sceneVersion} /></Suspense>}

      {/* Post: GTAO-class ambient occlusion (corner darkening = the key interior cue),
          subtle bloom on highlights, and SMAA edge AA. */}
      <EffectComposer enabled={!pathTracing} enableNormalPass multisampling={0}>
        <N8AO aoRadius={1.0} distanceFalloff={1.0} intensity={1.3} quality="performance" halfRes />
        <Bloom intensity={0.11} luminanceThreshold={0.96} luminanceSmoothing={0.25} mipmapBlur />
        {/* Gentle photographic edge falloff — the "graded frame" cue. Kept subtle on purpose. */}
        <Vignette eskil={false} offset={0.26} darkness={0.24} />
        <SMAA />
      </EffectComposer>

      <CameraRig
        defaultPosition={defaultOrbitPos}
        defaultTarget={defaultOrbitTarget}
        worldCenter={[cx, 1.2, -cy]}
        zonePolys={scene.zones.map((z) => z.polygon)}
      />
      <ItemGizmo />
    </Canvas>
    </CanvasErrorBoundary>
    {/* Covers the viewport until the scene has actually loaded + settled — the room appears
        assembled and snappy rather than building itself in front of the user. */}
    <ViewportLoader />
    <ViewChips reg={reg} />
    <MarkupToggle scene={scene} />
    <PathTraceBadge />
   </div>
  )
}
