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
import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, Html, Environment, Lightformer, ContactShadows, SoftShadows } from '@react-three/drei'
import { EffectComposer, N8AO, Bloom, SMAA } from '@react-three/postprocessing'
import { useScene } from '../scene/store'
import { useSelection } from '../scene/selection'
import { useRenderSettings } from '../scene/render-settings'
import { buildWaypoints, surfaceLabels, regionLabels, prettyLabel } from '../scene/waypoints'
import { getMaps, mapsReady, whenMapsReady, preloadRealSets, materialKind, tileSizeFor, type MaterialKind, type MaterialMaps } from './textures'
import { wallPieces } from './wall-segments'
import type { ItemNode, LightingPreset, Material, OpeningNode, WallNode, ZoneNode } from '../scene/types'

const WALL_THICKNESS = 0.12
const GLASS_THICKNESS = 0.04
const HIGHLIGHT = '#B5966D' // wright-accent
const deg = (d: number) => (d * Math.PI) / 180

/** Per-class normal-map strength — stronger relief on tactile materials (stone grout, wood
 *  grain, brick mortar), gentle on plaster so it stays a smooth wall. */
const normalScaleByKind: Record<MaterialKind, THREE.Vector2> = {
  wood: new THREE.Vector2(1.0, 1.0),
  stone: new THREE.Vector2(0.85, 0.85),
  plaster: new THREE.Vector2(0.6, 0.6),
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

/** Build a box whose UVs are scaled so the texture tiles at real-world size. */
function useTiledBox(w: number, h: number, d: number, tile: number) {
  return useMemo(() => {
    const g = new THREE.BoxGeometry(w, h, d)
    scaleUV(g, w / tile, h / tile)
    return g
  }, [w, h, d, tile])
}
/** Build a plane whose UVs are scaled so the texture tiles at real-world size. */
function useTiledPlane(w: number, h: number, tile: number) {
  return useMemo(() => {
    const g = new THREE.PlaneGeometry(w, h)
    scaleUV(g, w / tile, h / tile)
    return g
  }, [w, h, tile])
}
function scaleUV(g: THREE.BufferGeometry, sx: number, sy: number) {
  const uv = g.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy)
  uv.needsUpdate = true
}

/** Resolve a material's maps without ever showing the black "still-decoding" texture. If the
 *  target set is already loaded we use it directly; otherwise we display the instant procedural
 *  version of the same material as a placeholder and swap to the photo once it decodes. */
function useStableMaps(name: string, color: string, pbr: boolean): { maps: MaterialMaps; tile: number } {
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
  return { maps, tile }
}

function TexturedBox({ size, position, rotY, material, glow, events }: {
  size: [number, number, number]; position: [number, number, number]; rotY: number
  material: Material; glow?: number; events?: PointerEvts
}) {
  const [w, h, d] = size
  const pbr = useRenderSettings((s) => s.texturePbr)
  const kind = materialKind(material.name)
  const { maps, tile } = useStableMaps(material.name, material.color, pbr)
  const geo = useTiledBox(w, h, d, tile)
  return (
    <mesh geometry={geo} position={position} rotation={[0, rotY, 0]} castShadow receiveShadow {...events}>
      <meshPhysicalMaterial
        map={maps.map}
        color={maps.tintable ? material.color : '#ffffff'}
        normalMap={maps.normalMap}
        roughnessMap={maps.roughnessMap}
        aoMap={maps.aoMap}
        normalScale={normalScaleByKind[kind]}
        emissive={HIGHLIGHT}
        emissiveIntensity={glow ?? 0}
        {...pbrByKind[kind]}
      />
    </mesh>
  )
}

function Wall({ wall, openings, label, hovered, selected, onHover, onSelect }: {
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
  const glow = selected ? 0.55 : hovered ? 0.28 : 0
  const mx = (wall.start[0] + wall.end[0]) / 2
  const my = (wall.start[1] + wall.end[1]) / 2

  return (
    <group>
      {pieces.map((p, i) => {
        const pos: [number, number, number] = [wall.start[0] + ux * p.cx, (p.y0 + p.y1) / 2, -(wall.start[1] + uy * p.cx)]
        if (p.kind === 'glass') {
          return (
            <mesh key={i} position={pos} rotation={[0, rotY, 0]} {...events}>
              <boxGeometry args={[p.width, p.y1 - p.y0, GLASS_THICKNESS]} />
              <meshPhysicalMaterial color="#bcd2da" transmission={0.92} roughness={0.05} thickness={0.05} ior={1.5} metalness={0} transparent envMapIntensity={1} />
            </mesh>
          )
        }
        return (
          <TexturedBox key={i} size={[p.width + 0.01, p.y1 - p.y0, WALL_THICKNESS]} position={pos} rotY={rotY} material={wall.material} glow={glow} events={events} />
        )
      })}
      {(hovered || selected) && label && <HoverLabel text={label} position={[mx, wall.height + 0.4, -my]} />}
    </group>
  )
}

function Floor({ zone, label, hovered, selected, onHover, onSelect }: {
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
  const { maps, tile } = useStableMaps(zone.floorMaterial.name, zone.floorMaterial.color, pbr)
  const geo = useTiledPlane(w, h, tile)
  const glow = selected ? 0.45 : hovered ? 0.22 : 0
  return (
    <mesh
      geometry={geo}
      position={[(minX + maxX) / 2, 0.02, -(minY + maxY) / 2]}
      rotation={[-Math.PI / 2, 0, 0]}
      receiveShadow
      onPointerOver={(e) => { e.stopPropagation(); onHover(zone.id) }}
      onPointerOut={(e) => { e.stopPropagation(); onHover(null) }}
      onClick={(e) => { e.stopPropagation(); onSelect({ kind: 'zone', id: zone.id }) }}
    >
      <meshPhysicalMaterial map={maps.map} color={maps.tintable ? zone.floorMaterial.color : '#ffffff'} normalMap={maps.normalMap} roughnessMap={maps.roughnessMap} aoMap={maps.aoMap} normalScale={normalScaleByKind[kind]} emissive={HIGHLIGHT} emissiveIntensity={glow} {...pbrByKind[kind]} />
      {(hovered || selected) && label && <HoverLabel text={label} position={[0, 0, 0.6]} />}
    </mesh>
  )
}

function Item({ item }: { item: ItemNode }) {
  const { width, depth, height } = item.dimensions
  const material: Material = { name: 'upholstery fabric', color: item.color ?? '#B5966D' }
  return (
    <TexturedBox
      size={[width, height, depth]}
      position={[item.position[0], height / 2, -item.position[1]]}
      rotY={deg(item.rotation)}
      material={material}
    />
  )
}

function HoverLabel({ text, position }: { text: string; position: [number, number, number] }) {
  return (
    <Html position={position} center distanceFactor={12} zIndexRange={[100, 0]} style={{ pointerEvents: 'none' }}>
      <div className="whitespace-nowrap rounded-md bg-wright-black/90 px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-wright-accent ring-1 ring-wright-accent/40">
        {text}
      </div>
    </Html>
  )
}

/** Self-contained studio IBL — soft overhead key + cooler side fills, no external HDRI. */
function StudioEnvironment({ intensity, color }: { intensity: number; color: string }) {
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

export default function SceneCanvas() {
  const scene = useScene((s) => s.scene)
  const selection = useSelection((s) => s.selection)
  const select = useSelection((s) => s.select)
  const clear = useSelection((s) => s.clear)
  const [hovered, setHovered] = useState<string | null>(null)

  // Warm every real PBR set in the background so material swaps are instant after first paint.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 200))
    idle(() => preloadRealSets())
  }, [])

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
  const L = LIGHTING[scene.lighting]

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [cx - span * 0.9, span * 0.85, cy + span * 0.9], fov: 42 }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      className="bg-wright-black"
      onPointerMissed={() => clear()}
    >
      <SoftShadows size={28} samples={16} focus={0.9} />
      <StudioEnvironment intensity={L.env} color={L.envColor} />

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

      <group>
        {scene.zones.map((z) => (
          <Floor key={z.id} zone={z} label={zoneLabels[z.id]} hovered={hovered === z.id} selected={selection?.kind === 'zone' && selection.id === z.id} onHover={setHovered} onSelect={select} />
        ))}
        {scene.walls.map((w) => (
          <Wall key={w.id} wall={w} openings={scene.openings} label={wallLabels[w.id]} hovered={hovered === w.id} selected={selection?.kind === 'wall' && selection.id === w.id} onHover={setHovered} onSelect={select} />
        ))}
        {scene.items.map((it) => <Item key={it.id} item={it} />)}
      </group>

      {/* Soft contact shadow grounds the whole floorplate. */}
      <ContactShadows position={[cx, 0.01, -cy]} scale={span * 2} resolution={1024} blur={2.4} opacity={0.55} far={6} />

      {/* Post: GTAO-class ambient occlusion (corner darkening = the key interior cue),
          subtle bloom on highlights, and SMAA edge AA. */}
      <EffectComposer enableNormalPass multisampling={0}>
        <N8AO aoRadius={1.2} distanceFalloff={1.0} intensity={2.2} quality="performance" halfRes />
        <Bloom intensity={0.18} luminanceThreshold={0.9} luminanceSmoothing={0.3} mipmapBlur />
        <SMAA />
      </EffectComposer>

      <OrbitControls target={[cx, 1.0, -cy]} enableDamping makeDefault minDistance={3} maxDistance={span * 3} maxPolarAngle={Math.PI / 2.05} />
    </Canvas>
  )
}
