/**
 * Kitchen runs as Pascal's native cabinets (carcass, plinth, worktop, fronts, handles, sink,
 * hob, hood, dishwasher, fridge column) instead of recipe boxes. The engine's fixtures say
 * where each run is and how long; this file decides the modules along it, deterministically.
 *
 * A run is a `cabinet` node (base / wall / tall tier) whose children are `cabinet-module`
 * nodes positioned along its local x (centred), each with a bottom-to-top compartment stack.
 */
import { CabinetModuleNode, CabinetNode, type AnyNode } from '@pascal-app/core'
import type { SceneFixture, SceneModel } from '@wright/engine'
import type { MaterialBundle } from './materials'

type Style = { frontStyle: 'slab' | 'shaker' | 'raised-arch'; handleStyle: 'none' | 'bar' | 'cutout' | 'hole' | 'knob'; hardware: string }

/** Kitchen character per look (fronts and worktop materials come from the design's finishes). */
const STYLE: Record<string, Style> = {
  'sand-linen': { frontStyle: 'slab', handleStyle: 'bar', hardware: 'library:metal-brass' },
  'quiet-luxury': { frontStyle: 'slab', handleStyle: 'cutout', hardware: 'library:metal-brass' },
  'neo-classic': { frontStyle: 'raised-arch', handleStyle: 'knob', hardware: 'library:metal-brass' },
  boho: { frontStyle: 'shaker', handleStyle: 'knob', hardware: 'library:metal-brass' },
}

type Kind = 'sink' | 'dishwasher' | 'cooktop' | 'drawers' | 'doors' | 'fridge' | 'wall-doors' | 'hood'
interface Module { kind: Kind; width: number }

let seq = 0
const cc = (c: Record<string, unknown>) => ({ id: `cc_w${(seq++).toString(36)}`, ...c })

function stack(kind: Kind): unknown[] {
  switch (kind) {
    case 'sink': return [cc({ type: 'door', doorType: 'double' }), cc({ type: 'sink', sinkLayout: 'single' })]
    case 'dishwasher': return [cc({ type: 'dishwasher', height: 0.72 })]
    case 'cooktop': return [cc({ type: 'drawer', drawerCount: 2 }), cc({ type: 'cooktop-gas', height: 0.08, cooktopLayout: 'gas-5burner-wok', cooktopBurnersOn: false, cooktopActiveBurners: [], cooktopKnobProgress: [], cooktopShowGrate: true })]
    case 'drawers': return [cc({ type: 'drawer', drawerCount: 3 })]
    case 'doors': return [cc({ type: 'drawer', drawerCount: 1, height: 0.18 }), cc({ type: 'door', doorType: 'double', shelfCount: 1 })]
    case 'fridge': return [cc({ type: 'fridge-bottom-freezer' })]
    case 'wall-doors': return [cc({ type: 'door', doorType: 'double', shelfCount: 1 })]
    case 'hood': return [cc({ type: 'hood-pyramid' })]
  }
}

/** Fill `width` with plain modules of 0.4–0.6 m (even split). */
function fill(width: number, kind: 'drawers' | 'doors' | 'wall-doors'): Module[] {
  if (width < 0.2) return []
  const n = Math.max(1, Math.ceil(width / 0.6 - 1e-6))
  return Array.from({ length: n }, (_, i) => ({ kind: kind === 'doors' && i % 2 === 1 ? 'drawers' : kind, width: width / n }))
}

/** Base runs: the longest takes sink + dishwasher (+ fridge column if long enough); the next the hob. */
export function planKitchen(fixtures: SceneFixture[]) {
  const bases = fixtures.filter((f) => f.kind === 'kitchen_base').sort((a, b) => b.w - a.w)
  const uppers = fixtures.filter((f) => f.kind === 'kitchen_upper')
  const plans = new Map<string, { modules: Module[]; fridge: boolean }>()
  const hobRun = bases.length > 1 ? bases[1] : bases[0]
  bases.forEach((f, i) => {
    const fridge = i === 0 && f.w >= 2.6
    const usable = f.w - (fridge ? 0.76 : 0)
    const fixed: Module[] = []
    if (i === 0) fixed.push({ kind: 'sink', width: 0.8 }, { kind: 'dishwasher', width: 0.6 })
    if (f === hobRun) fixed.push({ kind: 'cooktop', width: 0.75 })
    const rest = Math.max(0, usable - fixed.reduce((s, m) => s + m.width, 0))
    // What's left goes either side of the fixed modules; a remainder too narrow to split goes to
    // one side, and one too narrow for a module widens the first fixed one — the run always fills
    // its fixture, so two runs on one wall meet.
    const split = rest / 2 >= 0.2
    const left = split ? fill(rest / 2, 'drawers') : []
    const right = fill(split ? rest - rest / 2 : rest, 'doors')
    if (!left.length && !right.length && rest > 0 && fixed.length) fixed[0] = { ...fixed[0]!, width: fixed[0]!.width + rest }
    plans.set(f.id, { modules: [...left, ...fixed, ...right], fridge })
  })
  for (const f of uppers) plans.set(f.id, { modules: fill(f.w, 'wall-doors'), fridge: false })
  return plans
}

const rotY = (heading: number) => ((180 - heading) * Math.PI) / 180

export function kitchenNodes(model: SceneModel, levelId: string, mats: MaterialBundle) {
  const style = STYLE[model.lookId] ?? STYLE['sand-linen']!
  const nodes: Record<string, AnyNode> = {}
  const runs: { fixtureId: string; roomId: string; ids: string[] }[] = []
  const plans = planKitchen(model.fixtures)

  for (const f of model.fixtures) {
    const plan = plans.get(f.id)
    if (!plan) continue
    const front = mats.refFor(f.fronts.material)
    const top = f.top ? mats.refFor(f.top.material) : front
    const slots = { front, carcass: front, plinth: front, countertop: top, hardware: style.hardware }
    const wall = f.kind === 'kitchen_upper'
    const depth = wall ? 0.35 : 0.6
    const carcassHeight = wall ? 0.72 : 0.8
    const runWidth = plan.modules.reduce((s, m) => s + m.width, 0)
    const rot = rotY(f.rot)
    // The run sits against the same wall line as the fixture; the fridge column (if any) takes
    // the right-hand end of the fixture, so the base run shifts left by half its width.
    const shift = plan.fridge ? -0.76 / 2 : 0
    const along: [number, number] = [Math.cos(rot), -Math.sin(rot)]
    const centre: [number, number] = [f.at[0] + along[0] * shift, -f.at[1] + along[1] * shift]
    const runId = `cabinet_${safe(f.id)}`
    const shared = {
      depth, carcassHeight, plinthHeight: wall ? 0 : 0.1, toeKickDepth: 0.075,
      frontStyle: style.frontStyle, handleStyle: style.handleStyle, handlePosition: wall ? 'center' : 'auto',
      frontOverlay: 'full', panelReady: true, slots,
    } as const
    const children: string[] = []
    let x = -runWidth / 2
    plan.modules.forEach((m, i) => {
      const id = `cabinet-module_${safe(f.id)}-${i}`
      nodes[id] = CabinetModuleNode.parse({
        id, name: m.kind, parentId: runId, ...shared,
        cabinetType: 'base', width: m.width,
        position: [x + m.width / 2, 0, 0], rotation: 0,
        showPlinth: false, withCountertop: false, countertopThickness: 0,
        stack: stack(m.kind),
      }) as AnyNode
      children.push(id)
      x += m.width
    })
    nodes[runId] = CabinetNode.parse({
      id: runId, name: wall ? 'Wall units' : 'Base units', parentId: levelId, ...shared,
      runTier: wall ? 'wall' : 'base', width: runWidth,
      position: [centre[0], wall ? f.elevation : 0, centre[1]], rotation: rot,
      showPlinth: !wall, withCountertop: !wall, countertopThickness: wall ? 0 : 0.03, countertopOverhang: 0.02,
      withFinishedEnds: true, children,
      metadata: { wright: { fixtureId: f.id, roomId: f.roomId } },
    }) as AnyNode
    const ids = [runId, ...children]
    if (plan.fridge) {
      const tallId = `cabinet_${safe(f.id)}-tall`
      const modId = `cabinet-module_${safe(f.id)}-fridge`
      const off = f.w / 2 - 0.76 / 2
      nodes[modId] = CabinetModuleNode.parse({
        id: modId, name: 'fridge', parentId: tallId, ...shared, cabinetType: 'tall', width: 0.76,
        carcassHeight: 2.07, position: [0, 0, 0], rotation: 0, stack: stack('fridge'),
      }) as AnyNode
      nodes[tallId] = CabinetNode.parse({
        id: tallId, name: 'Fridge column', parentId: levelId, ...shared, runTier: 'tall', width: 0.76,
        carcassHeight: 2.07, position: [f.at[0] + along[0] * off, 0, -f.at[1] + along[1] * off], rotation: rot,
        showPlinth: true, withCountertop: false, children: [modId],
        metadata: { wright: { fixtureId: f.id, roomId: f.roomId } },
      }) as AnyNode
      ids.push(tallId, modId)
    }
    runs.push({ fixtureId: f.id, roomId: f.roomId, ids })
  }
  return { nodes, runs }
}

const safe = (s: string) => s.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')
