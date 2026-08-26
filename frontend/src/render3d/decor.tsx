/**
 * Decor — the deterministic architecture details that make a bare shell read as a real
 * interior: door LEAVES in door openings (a doorway that is just a hole reads as a game
 * level), curtain panels + rod on windows, a cornice where wall meets ceiling, and a flush
 * ceiling fixture per room. All derived from the scene IR (openings/walls/zones), no new
 * state, no assets — plain geometry with restrained finishes.
 *
 * Coordinate conventions match SceneCanvas: scene [x, y] → world [x, up, -y]; a wall's local
 * frame runs along its unit vector (ux, uy) with yaw rotY = atan2(dy, dx).
 */
import { memo, useMemo } from 'react'
import * as THREE from 'three'
import type { OpeningNode, WallNode, ZoneNode } from '../scene/types'
import { KITCHEN, computeKitchenRun } from '../scene/kitchen-run'

const TRIM_COLOR = '#F1EDE6' // painted trim — matches casings/baseboards in SceneCanvas
const BRASS = '#8C6F4A'
const CORNICE_H = 0.07
const deg = (d: number) => (d * Math.PI) / 180

/** Wall-local geometry shared by the opening decorations. */
function wallFrame(wall: WallNode) {
  const dx = wall.end[0] - wall.start[0], dy = wall.end[1] - wall.start[1]
  const L = Math.hypot(dx, dy) || 1
  return { ux: dx / L, uy: dy / L, L, rotY: Math.atan2(dy, dx) }
}

/** Unit normal on the room side of the wall at scene point (px, py). */
function inwardNormal(ux: number, uy: number, px: number, py: number, roomCenter: [number, number]): [number, number] {
  let nx = -uy, ny = ux
  if ((roomCenter[0] - px) * nx + (roomCenter[1] - py) * ny < 0) { nx = -nx; ny = -ny }
  return [nx, ny]
}

/** A painted door leaf hinged at the opening's left jamb, swung ~72° into the room, with a
 *  brass handle. The swing keeps the doorway reading open (light and views still pass) while
 *  giving the hole the slab of joinery that makes it a door. */
function DoorLeaf({ opening, wall, roomCenter }: { opening: OpeningNode; wall: WallNode; roomCenter: [number, number] }) {
  const { ux, uy, L, rotY } = wallFrame(wall)
  const c = opening.position * L
  const w = opening.width
  const h = Math.min(wall.height, opening.height)
  // hinge at the left jamb (scene space)
  const hx = wall.start[0] + ux * (c - w / 2)
  const hy = wall.start[1] + uy * (c - w / 2)
  const [nx, ny] = inwardNormal(ux, uy, hx, hy, roomCenter)
  // Rotating the wall direction by +90° gives (-uy, ux); if that is the inward side the leaf
  // swings positive, else negative — so it always opens INTO the room.
  const s = -uy * nx + ux * ny > 0 ? 1 : -1
  const swing = s * deg(72)
  return (
    <group position={[hx, 0, -hy]} rotation={[0, rotY + swing, 0]}>
      <mesh position={[w / 2 - 0.02, (h - 0.04) / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w - 0.06, h - 0.04, 0.042]} />
        <meshStandardMaterial color={TRIM_COLOR} roughness={0.42} metalness={0} />
      </mesh>
      {/* lever handle near the free edge, room side */}
      <mesh position={[w - 0.13, 1.02, s * 0.045]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <capsuleGeometry args={[0.011, 0.1, 4, 10]} />
        <meshStandardMaterial color={BRASS} roughness={0.35} metalness={0.9} />
      </mesh>
    </group>
  )
}

/** Soft sine-fold curtain panel geometry — a plane whose Z ripples so it drapes rather than
 *  reading as a slab. Folds tighten slightly toward the leading edge. */
function curtainGeometry(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, 32, 1)
  const pos = g.attributes.position as THREE.BufferAttribute
  const folds = 5
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getX(i) / w + 0.5 // 0..1 across the panel
    pos.setZ(i, Math.sin(t * Math.PI * 2 * folds) * 0.045 * (0.65 + 0.35 * Math.sin(t * Math.PI)))
  }
  g.computeVertexNormals()
  return g
}

/** Curtain rod + a stacked panel either side of a window. Panels hang from just above the
 *  head casing to the floor, pushed ~10 cm into the room off the wall face. */
function WindowCurtains({ opening, wall, roomCenter }: { opening: OpeningNode; wall: WallNode; roomCenter: [number, number] }) {
  const { ux, uy, L, rotY } = wallFrame(wall)
  const c = opening.position * L
  const halfW = opening.width / 2
  const y0 = opening.sill ?? 0.9
  const y1 = Math.min(wall.height, y0 + opening.height)
  const rodY = Math.min(wall.height - CORNICE_H - 0.03, y1 + 0.14)
  const px = wall.start[0] + ux * c
  const py = wall.start[1] + uy * c
  const [nx, ny] = inwardNormal(ux, uy, px, py, roomCenter)
  const off = 0.1 // stand-off from the wall face into the room
  const panelW = 0.52
  const panelH = rodY - 0.05
  const geo = useMemo(() => curtainGeometry(panelW, panelH), [panelH])
  const at = (along: number, y: number): [number, number, number] => {
    const sx = wall.start[0] + ux * along + nx * off
    const sy = wall.start[1] + uy * along + ny * off
    return [sx, y, -sy]
  }
  const fabric = (
    <meshPhysicalMaterial color="#DAD4C8" roughness={0.92} metalness={0} sheen={0.5} sheenRoughness={0.8} envMapIntensity={0.3} side={THREE.DoubleSide} />
  )
  return (
    <group>
      {/* rod, brass, spanning the opening plus panel stack either side */}
      <mesh position={at(c, rodY)} rotation={[0, rotY, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.013, 0.013, opening.width + panelW * 2 + 0.2, 10]} />
        <meshStandardMaterial color={BRASS} roughness={0.4} metalness={0.9} />
      </mesh>
      <mesh geometry={geo} position={at(c - halfW - panelW / 2 + 0.08, panelH / 2 + 0.02)} rotation={[0, rotY, 0]} castShadow>
        {fabric}
      </mesh>
      <mesh geometry={geo} position={at(c + halfW + panelW / 2 - 0.08, panelH / 2 + 0.02)} rotation={[0, rotY, 0]} castShadow>
        {fabric}
      </mesh>
    </group>
  )
}

/** Per-opening decoration dispatcher — door leaf for doors, curtains for windows. */
function OpeningDecorBase({ opening, wall, roomCenter }: { opening: OpeningNode; wall: WallNode; roomCenter: [number, number] }) {
  return opening.type === 'door'
    ? <DoorLeaf opening={opening} wall={wall} roomCenter={roomCenter} />
    : <WindowCurtains opening={opening} wall={wall} roomCenter={roomCenter} />
}

/** Painted cornice strip where the wall meets the ceiling — same voice as the baseboard. */
function CorniceBase({ wall, thickness }: { wall: WallNode; thickness: number }) {
  const { L, rotY } = wallFrame(wall)
  const mx = (wall.start[0] + wall.end[0]) / 2
  const my = (wall.start[1] + wall.end[1]) / 2
  return (
    <mesh position={[mx, wall.height - CORNICE_H / 2, -my]} rotation={[0, rotY, 0]} castShadow receiveShadow>
      <boxGeometry args={[L + 0.02, CORNICE_H, thickness + 0.045]} />
      <meshStandardMaterial color={TRIM_COLOR} roughness={0.5} metalness={0} />
    </mesh>
  )
}

// ── kitchen run ──────────────────────────────────────────────────────────────
// Geometry comes from scene/kitchen-run.ts — the SAME computation collision uses
// (scene/obstacles.ts), so the drawn cabinets and the blocked floor strip agree.

/** Procedural kitchenette along the kitchen zone's best wall: plinth, 60 cm base-cabinet
 *  modules with brass pulls, stone countertop + backsplash, upper cabinets, cooktop + faucet.
 *  A core-and-shell kitchen zone with bare walls fails the "someone could live here" read
 *  harder than anything else; this gives it fitted joinery deterministically from the IR.
 *  Base runs split around door clearances; uppers additionally clear window spans. */
function KitchenetteBase({ zone, walls, openings }: { zone: ZoneNode; walls: WallNode[]; openings: OpeningNode[] }) {
  const K = KITCHEN
  const run = useMemo(() => computeKitchenRun(zone, walls, openings), [zone, walls, openings])

  if (!run) return null
  const at = (t: number, y: number, d: number): [number, number, number] =>
    [run.a[0] + run.u[0] * t + run.n[0] * d, y, -(run.a[1] + run.u[1] * t + run.n[1] * d)]
  const rot: [number, number, number] = [0, run.rotY, 0]
  const boxes: { pos: [number, number, number]; size: [number, number, number]; color: string; rough: number }[] = []

  for (const [t0, t1] of run.base) {
    const w = t1 - t0, mid = (t0 + t1) / 2
    // plinth + countertop + backsplash run continuously across the interval
    boxes.push({ pos: at(mid, K.plinthH / 2, K.plinthD / 2), size: [w, K.plinthH, K.plinthD], color: K.plinth, rough: 0.7 })
    boxes.push({ pos: at(mid, K.baseH + K.counterH / 2, K.counterD / 2), size: [w + 0.02, K.counterH, K.counterD], color: K.stone, rough: 0.28 })
    boxes.push({ pos: at(mid, K.baseH + K.counterH + K.splashH / 2, K.splashD / 2), size: [w, K.splashH, K.splashD], color: K.stone, rough: 0.32 })
    // base cabinet modules with a shadow gap between doors
    const nMods = Math.max(1, Math.round(w / K.module))
    const modW = w / nMods
    for (let m = 0; m < nMods; m++) {
      const c = t0 + modW * (m + 0.5)
      boxes.push({ pos: at(c, K.plinthH + (K.baseH - K.plinthH) / 2, K.baseD / 2), size: [modW - K.gap, K.baseH - K.plinthH, K.baseD], color: K.face, rough: 0.5 })
    }
  }
  for (const [t0, t1] of run.upper) {
    const w = t1 - t0
    const nMods = Math.max(1, Math.round(w / K.module))
    const modW = w / nMods
    for (let m = 0; m < nMods; m++) {
      const c = t0 + modW * (m + 0.5)
      boxes.push({ pos: at(c, (K.upperY0 + K.upperY1) / 2, K.upperD / 2), size: [modW - K.gap, K.upperY1 - K.upperY0, K.upperD], color: K.face, rough: 0.5 })
    }
  }

  // cooktop + faucet dress the longest base interval
  const main = run.base.reduce((p, c) => (c[1] - c[0] > p[1] - p[0] ? c : p), run.base[0])
  const hobT = main[0] + (main[1] - main[0]) * 0.3
  const faucetT = main[0] + (main[1] - main[0]) * 0.72
  const counterTop = K.baseH + K.counterH

  return (
    <group>
      {boxes.map((b, i) => (
        <mesh key={i} position={b.pos} rotation={rot} castShadow receiveShadow>
          <boxGeometry args={b.size} />
          <meshStandardMaterial color={b.color} roughness={b.rough} metalness={0} />
        </mesh>
      ))}
      {/* pulls: one brass bar per base module across each interval */}
      {run.base.flatMap(([t0, t1], j) => {
        const w = t1 - t0
        const nMods = Math.max(1, Math.round(w / K.module))
        const modW = w / nMods
        return Array.from({ length: nMods }, (_, m) => (
          <mesh key={`p${j}.${m}`} position={at(t0 + modW * (m + 0.5), K.baseH - 0.06, K.baseD + 0.015)} rotation={rot} castShadow>
            <boxGeometry args={[0.14, 0.012, 0.012]} />
            <meshStandardMaterial color={BRASS} roughness={0.35} metalness={0.9} />
          </mesh>
        ))
      })}
      {/* cooktop: dark glass slab flush on the counter */}
      <mesh position={at(hobT, counterTop + 0.006, K.counterD / 2)} rotation={rot}>
        <boxGeometry args={[0.58, 0.012, 0.5]} />
        <meshPhysicalMaterial color="#101010" roughness={0.15} metalness={0.2} clearcoat={0.6} />
      </mesh>
      {/* faucet: riser + spout over a shallow sink recess */}
      <mesh position={at(faucetT, counterTop + 0.002, K.counterD / 2)} rotation={rot}>
        <boxGeometry args={[0.56, 0.008, 0.42]} />
        <meshStandardMaterial color="#8f9296" roughness={0.35} metalness={0.9} />
      </mesh>
      <mesh position={at(faucetT, counterTop + 0.12, 0.1)} rotation={rot} castShadow>
        <cylinderGeometry args={[0.014, 0.014, 0.24, 10]} />
        <meshStandardMaterial color="#b9bcbf" roughness={0.25} metalness={1} />
      </mesh>
      <mesh position={at(faucetT, counterTop + 0.235, 0.19)} rotation={[Math.PI / 2, run.rotY, 0]} castShadow>
        <cylinderGeometry args={[0.011, 0.011, 0.2, 10]} />
        <meshStandardMaterial color="#b9bcbf" roughness={0.25} metalness={1} />
      </mesh>
    </group>
  )
}

/** Sockets + a light switch — the tiny wall furniture that makes plaster read inhabited.
 *  A switch lands beside each door's latch jamb at 1.15 m; two sockets sit low on long
 *  opening-free stretches. Plates render on the room side only. */
function WallPlatesBase({ wall, openings, roomCenter, thickness }: {
  wall: WallNode; openings: OpeningNode[]; roomCenter: [number, number]; thickness: number
}) {
  const { ux, uy, L, rotY } = wallFrame(wall)
  const mine = openings.filter((o) => o.wallId === wall.id)
  const spans: [number, number][] = mine.map((o) => {
    const c = o.position * L
    return [c - o.width / 2 - 0.12, c + o.width / 2 + 0.12]
  })
  const clear = (t: number) => t > 0.22 && t < L - 0.22 && spans.every(([s0, s1]) => t < s0 || t > s1)
  const [nx, ny] = inwardNormal(ux, uy, (wall.start[0] + wall.end[0]) / 2, (wall.start[1] + wall.end[1]) / 2, roomCenter)
  const off = thickness / 2 + 0.008
  const at = (t: number, y: number): [number, number, number] =>
    [wall.start[0] + ux * t + nx * off, y, -(wall.start[1] + uy * t + ny * off)]
  const plates: { t: number; y: number; switch_?: boolean }[] = []
  for (const o of mine.filter((o) => o.type === 'door')) {
    const t = o.position * L + o.width / 2 + 0.2
    if (clear(t)) plates.push({ t, y: 1.15, switch_: true })
  }
  for (const t of [L * 0.25, L * 0.78]) if (clear(t)) plates.push({ t, y: 0.32 })
  return (
    <group>
      {plates.map((p, i) => (
        <group key={i}>
          <mesh position={at(p.t, p.y)} rotation={[0, rotY, 0]}>
            <boxGeometry args={[0.084, 0.084, 0.012]} />
            <meshStandardMaterial color="#F4F1EA" roughness={0.4} metalness={0} />
          </mesh>
          {p.switch_ && (
            <mesh position={at(p.t, p.y)} rotation={[0, rotY, 0]}>
              <boxGeometry args={[0.032, 0.05, 0.02]} />
              <meshStandardMaterial color="#EDEAE2" roughness={0.35} metalness={0} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  )
}

/** Flush-mount ceiling light at a zone's centre: white base + warm emissive diffuser. Emissive
 *  only (no real light — the preset rig already lights the room); bloom catches the glow.
 *  Materials are transparent so the Ceilings fade group can dissolve fixtures with the ceiling. */
function CeilingFixtureBase({ zone, height }: { zone: ZoneNode; height: number }) {
  const xs = zone.polygon.map((p) => p[0])
  const ys = zone.polygon.map((p) => p[1])
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2
  return (
    <group position={[cx, height, -cy]}>
      <mesh position={[0, -0.015, 0]}>
        <cylinderGeometry args={[0.15, 0.15, 0.03, 24]} />
        <meshStandardMaterial color={TRIM_COLOR} roughness={0.5} metalness={0} transparent />
      </mesh>
      <mesh position={[0, -0.05, 0]}>
        <cylinderGeometry args={[0.115, 0.125, 0.045, 24]} />
        <meshPhysicalMaterial color="#fffaf0" emissive="#ffedd0" emissiveIntensity={1.4} roughness={0.4} transparent />
      </mesh>
    </group>
  )
}

// Memo wrappers: these are rendered one-per-opening / per-wall / per-zone inside the scene map,
// which re-runs on every edit. Their props are ref-stable across an unrelated edit (the store
// preserves each node's identity; roomCenter is a memoized tuple), so memo skips rebuilding the
// door leaves, curtains, sockets and cabinet runs when something elsewhere moved.
export const OpeningDecor = memo(OpeningDecorBase)
export const Cornice = memo(CorniceBase)
export const Kitchenette = memo(KitchenetteBase)
export const WallPlates = memo(WallPlatesBase)
export const CeilingFixture = memo(CeilingFixtureBase)
