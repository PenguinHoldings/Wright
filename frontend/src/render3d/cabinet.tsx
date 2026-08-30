/**
 * CabinetUnit — the parametric renderer for a single kitchen ITEM (pillar C). Cabinets and
 * appliances have no GLB; this draws one unit at the item's real footprint so a placed base
 * cabinet reads as a cabinet (carcass, stone counter, brass pull), not a plain box. It renders
 * in scene space using the same grounding convention as ItemBox, so placement/collision/gizmo
 * all keep treating it as an ordinary item.
 */
import { KITCHEN } from '../scene/kitchen-run'
import type { ItemNode } from '../scene/types'
import { yawToThree } from './orientation'

const FLOOR_Y = 0.02
const BRASS = '#8C6F4A'
const METAL = '#c9ccd0'

type PointerEvts = {
  onPointerOver?: (e: { stopPropagation: () => void }) => void
  onPointerOut?: (e: { stopPropagation: () => void }) => void
  onClick?: (e: { stopPropagation: () => void }) => void
}

function kindOf(assetKey: string): 'base' | 'sink' | 'wall' | 'tall' | 'island' | 'fridge' | 'cooker' | 'dishwasher' | 'appliance' {
  const k = assetKey.split('.')[1] ?? ''
  if (['base', 'sink', 'wall', 'tall', 'island', 'fridge', 'cooker', 'dishwasher'].includes(k)) return k as ReturnType<typeof kindOf>
  return assetKey.startsWith('appliance') ? 'appliance' : 'base'
}

export default function CabinetUnit({ item, events }: { item: ItemNode; events?: PointerEvts }) {
  const { width: w, depth: d, height: h } = item.dimensions
  const kind = kindOf(item.assetKey)
  const K = KITCHEN

  // Group grounded exactly like ItemBox: origin on the floor at the item's position, rotated
  // about up. Local frame: X = width (along wall), Z = depth (into room), Y = up from 0.
  const group = (children: React.ReactNode) => (
    <group position={[item.position[0], FLOOR_Y, -item.position[1]]} rotation={[0, yawToThree(item.rotation), 0]} {...events}>
      {children}
    </group>
  )

  const face = <meshStandardMaterial color={K.face} roughness={0.5} metalness={0} />
  const stone = <meshStandardMaterial color={K.stone} roughness={0.3} metalness={0} />
  const plinthMat = <meshStandardMaterial color={K.plinth} roughness={0.7} metalness={0} />
  const metalMat = <meshStandardMaterial color={METAL} roughness={0.35} metalness={0.85} />

  // A brass pull bar on the front (+Z) face at height y.
  const pull = (y: number) => (
    <mesh position={[0, y, d / 2 + 0.012]} castShadow>
      <boxGeometry args={[Math.min(0.16, w * 0.4), 0.014, 0.014]} />
      <meshStandardMaterial color={BRASS} roughness={0.35} metalness={0.9} />
    </mesh>
  )

  // Wall cabinets hang; everything else stands on the floor.
  if (kind === 'wall') {
    const y0 = 1.45
    return group(
      <>
        <mesh position={[0, y0 + h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          {face}
        </mesh>
        {pull(y0 + 0.06)}
      </>,
    )
  }

  if (kind === 'fridge' || kind === 'dishwasher') {
    return group(
      <>
        <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          {metalMat}
        </mesh>
        {/* vertical handle on the front-right */}
        <mesh position={[w / 2 - 0.06, h * 0.55, d / 2 + 0.02]} castShadow>
          <boxGeometry args={[0.02, h * 0.5, 0.02]} />
          <meshStandardMaterial color="#8f9296" roughness={0.3} metalness={1} />
        </mesh>
      </>,
    )
  }

  if (kind === 'cooker') {
    const bodyH = h - 0.02
    return group(
      <>
        <mesh position={[0, bodyH / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, bodyH, d]} />
          {metalMat}
        </mesh>
        {/* glass hob */}
        <mesh position={[0, h, 0]}>
          <boxGeometry args={[w - 0.02, 0.02, d - 0.04]} />
          <meshPhysicalMaterial color="#101010" roughness={0.15} metalness={0.2} clearcoat={0.6} />
        </mesh>
        {pull(h * 0.62)}
      </>,
    )
  }

  // base / sink / tall / island — a carcass with a stone top (and a plinth for base-height units).
  const hasCounter = kind !== 'tall'
  const counterH = hasCounter ? K.counterH : 0
  const plinthH = K.plinthH
  const carcassH = h - counterH - plinthH
  const modules = Math.max(1, Math.round(w / K.module))
  const modW = w / modules

  return group(
    <>
      {/* plinth */}
      <mesh position={[0, plinthH / 2, 0]} receiveShadow>
        <boxGeometry args={[w, plinthH, d * 0.92]} />
        {plinthMat}
      </mesh>
      {/* carcass, split into door modules with a shadow gap */}
      {Array.from({ length: modules }, (_, m) => (
        <mesh key={m} position={[-w / 2 + modW * (m + 0.5), plinthH + carcassH / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[modW - K.gap, carcassH, d]} />
          {face}
        </mesh>
      ))}
      {/* one pull per module */}
      {Array.from({ length: modules }, (_, m) => (
        <mesh key={`p${m}`} position={[-w / 2 + modW * (m + 0.5), plinthH + carcassH - 0.08, d / 2 + 0.012]} castShadow>
          <boxGeometry args={[Math.min(0.14, modW * 0.5), 0.014, 0.014]} />
          <meshStandardMaterial color={BRASS} roughness={0.35} metalness={0.9} />
        </mesh>
      ))}
      {/* stone counter */}
      {hasCounter && (
        <mesh position={[0, h - counterH / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w + 0.02, counterH, d + 0.03]} />
          {stone}
        </mesh>
      )}
      {/* sink: a shallow recess + a mixer riser on the counter */}
      {kind === 'sink' && (
        <>
          <mesh position={[0, h + 0.004, 0]}>
            <boxGeometry args={[Math.min(0.5, w - 0.1), 0.01, d - 0.14]} />
            <meshStandardMaterial color="#8f9296" roughness={0.3} metalness={0.9} />
          </mesh>
          <mesh position={[0, h + 0.12, -d * 0.28]} castShadow>
            <cylinderGeometry args={[0.014, 0.014, 0.24, 10]} />
            <meshStandardMaterial color="#b9bcbf" roughness={0.25} metalness={1} />
          </mesh>
        </>
      )}
    </>,
  )
}
