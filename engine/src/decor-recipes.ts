/**
 * Decor recipes (REWORK.md §6 — unstyled rooms read as gimmicky): curtains, cushions, a floor
 * plant, a table lamp, a vase with branches and a bed throw. Same procedural format as the
 * furniture recipes (x = width, y = up, z = depth, front faces +z, footprint centred on y = 0).
 * Styling only — never priced, never selectable.
 */
import type { Expr, Recipe, RecipeParameter } from './recipes'

const add = (...args: Expr[]): Expr => ({ op: 'add', args })
const sub = (...args: Expr[]): Expr => ({ op: 'sub', args })
const mul = (...args: Expr[]): Expr => ({ op: 'mul', args })
const div = (...args: Expr[]): Expr => ({ op: 'div', args })
const half = (e: Expr): Expr => div(e, 2)
const floor = (a: Expr): Expr => ({ op: 'floor', args: [a] })
const mod = (a: Expr, b: Expr): Expr => ({ op: 'mod', args: [a, b] })
const p = (id: string, label: string, value: number, min: number, max: number, extra: Partial<RecipeParameter> = {}): RecipeParameter =>
  ({ id, label, default: value, min, max, step: 0.01, unit: 'm', ...extra })

/** Floor-to-ceiling curtains: a rod and two gathered panels drawn to the sides of the window. */
export const curtainRecipe: Recipe = {
  version: 1, name: 'Curtains', description: 'A rod with two gathered panels.',
  parameters: [p('width', 'Width', 2.4, 0.8, 6, { axis: 'x' }), p('depth', 'Depth', 0.12, 0.06, 0.3, { axis: 'z' }), p('height', 'Height', 2.7, 1.2, 3.8, { axis: 'y' }), p('panel', 'Panel width', 0.45, 0.2, 1.2)],
  slots: [{ id: 'fabric', label: 'Fabric', color: '#e9e2d6' }, { id: 'rod', label: 'Rod', color: '#8a6a45', finish: 'metal' }],
  parts: [
    { id: 'rod', label: 'Rod', count: 1, shapes: [{ id: 'rod', primitive: 'box', slot: 'rod', size: ['width', 0.025, 0.025], position: [0, sub('height', 0.02), 0] }] },
    // Each panel is three pleats set alternately forward and back, so it reads as gathered fabric.
    { id: 'pleats', label: 'Pleats', count: 6, shapes: [{
      id: 'pleat', primitive: 'roundedBox', slot: 'fabric', radius: 0.02,
      size: [add(div('panel', 3), 0.04), sub('height', 0.06), mul(0.5, 'depth')],
      position: [
        add(mul(sub(floor(div('index', 3)), 0.5), sub('width', 'panel')), mul(sub(mod('index', 3), 1), div('panel', 3))),
        half(sub('height', 0.04)),
        mul(mod('index', 2), mul(0.45, 'depth')),
      ],
    }] },
  ],
  constraints: [{ left: mul(2, 'panel'), relation: 'lte', right: 'width', message: 'Panels wider than the rod' }],
}

/** A cushion (sofa or bed), slightly soft. */
export const cushionRecipe: Recipe = {
  version: 1, name: 'Cushion', description: 'A plump square cushion.',
  parameters: [p('width', 'Width', 0.45, 0.25, 0.8, { axis: 'x' }), p('depth', 'Depth', 0.14, 0.08, 0.3, { axis: 'z' }), p('height', 'Height', 0.45, 0.25, 0.8, { axis: 'y' })],
  slots: [{ id: 'fabric', label: 'Fabric', color: '#c49a63' }],
  parts: [{ id: 'cushion', label: 'Cushion', count: 1, shapes: [{ id: 'c', primitive: 'roundedBox', slot: 'fabric', radius: 0.06, size: ['width', 'height', 'depth'], position: [0, half('height'), 0] }] }],
  constraints: [],
}

/**
 * A floor plant (a fiddle-leaf fig): pot, soil, a trunk with two branches and a canopy of
 * individually angled leaves spread by the golden angle — stacked blobs read as a toy.
 */
const LEAVES = 54
const leafShapes = Array.from({ length: LEAVES }, (_, i) => {
  const a = i * 2.39996 // golden angle
  const v = 1 - (2 * (i + 0.5)) / LEAVES // +1 top … −1 bottom of the canopy
  const ring = Math.sqrt(1 - v * v)
  const r = 0.55 + 0.45 * ((i * 7) % 5) / 4 // not every leaf on the shell
  const round = (x: number) => Math.round(x * 1000) / 1000
  const canopy = sub('height', 'pot')
  return {
    id: `leaf${i}`, primitive: 'roundedBox' as const, slot: i % 3 === 0 ? 'leaves_light' : 'leaves', radius: 0.0025,
    size: [mul(0.3, 'width'), 0.006, mul(0.14, 'width')] as [Expr, Expr, Expr],
    position: [
      mul('width', round(0.36 * r * ring * Math.cos(a))),
      add('pot', mul(canopy, round(0.64 + 0.27 * v * r))),
      mul('depth', round(0.36 * r * ring * Math.sin(a))),
    ] as [Expr, Expr, Expr],
    // Point each leaf outward from the canopy, raised at the top and drooping below.
    rotation: [round(((i * 13) % 7 - 3) * 0.08), round(-a), round(Math.atan2(v, ring) * 0.7 - 0.15)] as [Expr, Expr, Expr],
  }
})
export const plantRecipe: Recipe = {
  version: 1, name: 'Plant', description: 'A potted fiddle-leaf fig.',
  parameters: [p('width', 'Width', 0.6, 0.3, 1.2, { axis: 'x' }), p('depth', 'Depth', 0.6, 0.3, 1.2, { axis: 'z' }), p('height', 'Height', 1.5, 0.6, 2.4, { axis: 'y' }), p('pot', 'Pot height', 0.4, 0.2, 0.7)],
  slots: [
    { id: 'pot', label: 'Pot', color: '#b8653f' }, { id: 'leaves', label: 'Leaves', color: '#56663f' },
    { id: 'leaves_light', label: 'Young leaves', color: '#6f8248' }, { id: 'trunk', label: 'Trunk', color: '#6b5a45', finish: 'wood' },
    { id: 'soil', label: 'Soil', color: '#3a3029' },
  ],
  parts: [
    { id: 'pot', label: 'Pot', count: 1, shapes: [{ id: 'pot', primitive: 'cylinder', slot: 'pot', size: [mul(0.6, 'width'), 'pot', mul(0.6, 'depth')], position: [0, half('pot'), 0] }] },
    { id: 'soil', label: 'Soil', count: 1, shapes: [{ id: 'soil', primitive: 'cylinder', slot: 'soil', size: [mul(0.55, 'width'), 0.02, mul(0.55, 'depth')], position: [0, sub('pot', 0.02), 0] }] },
    { id: 'trunk', label: 'Trunk', count: 1, shapes: [{ id: 'trunk', primitive: 'cylinder', slot: 'trunk', size: [0.035, mul(0.62, sub('height', 'pot')), 0.035], position: [0, add('pot', mul(0.31, sub('height', 'pot'))), 0] }] },
    { id: 'branches', label: 'Branches', count: 2, shapes: [{
      id: 'branch', primitive: 'cylinder', slot: 'trunk', size: [0.022, mul(0.3, sub('height', 'pot')), 0.022],
      position: [mul(sub('index', 0.5), mul(0.12, 'width')), add('pot', mul(0.6, sub('height', 'pot'))), 0], rotation: [0, 0, mul(sub(0.5, 'index'), 0.7)],
    }] },
    // Pascal takes at most 24 shapes per part.
    ...[0, 1, 2].map((k) => ({ id: `leaves${k}`, label: 'Leaves', count: 1, shapes: leafShapes.slice(k * 18, k * 18 + 18) })),
  ],
  constraints: [],
}

/** A table lamp: a base, a stem and a drum shade. */
export const tableLampRecipe: Recipe = {
  version: 1, name: 'Table lamp', description: 'A small lamp with a drum shade.',
  parameters: [p('width', 'Width', 0.3, 0.15, 0.5, { axis: 'x' }), p('depth', 'Depth', 0.3, 0.15, 0.5, { axis: 'z' }), p('height', 'Height', 0.5, 0.25, 0.8, { axis: 'y' })],
  slots: [{ id: 'base', label: 'Base', color: '#d8c9b1' }, { id: 'shade', label: 'Shade', color: '#f1ece3' }],
  parts: [
    { id: 'base', label: 'Base', count: 1, shapes: [{ id: 'base', primitive: 'cylinder', slot: 'base', size: [mul(0.45, 'width'), mul(0.45, 'height'), mul(0.45, 'depth')], position: [0, mul(0.225, 'height'), 0] }] },
    { id: 'shade', label: 'Shade', count: 1, shapes: [{ id: 'shade', primitive: 'cylinder', slot: 'shade', size: ['width', mul(0.4, 'height'), 'depth'], position: [0, mul(0.75, 'height'), 0] }] },
  ],
  constraints: [],
}

/** A vase with a few branches, for dining tables and consoles. */
export const vaseRecipe: Recipe = {
  version: 1, name: 'Vase', description: 'A vase with branches.',
  parameters: [p('width', 'Width', 0.22, 0.1, 0.5, { axis: 'x' }), p('depth', 'Depth', 0.22, 0.1, 0.5, { axis: 'z' }), p('height', 'Height', 0.7, 0.2, 1.2, { axis: 'y' })],
  slots: [{ id: 'vase', label: 'Vase', color: '#e7e2da' }, { id: 'stems', label: 'Stems', color: '#6f7a4f' }],
  parts: [
    { id: 'vase', label: 'Vase', count: 1, shapes: [{ id: 'vase', primitive: 'cylinder', slot: 'vase', size: ['width', mul(0.4, 'height'), 'depth'], position: [0, mul(0.2, 'height'), 0] }] },
    { id: 'stems', label: 'Stems', count: 3, shapes: [{
      id: 'stem', primitive: 'cylinder', slot: 'stems', size: [0.012, mul(0.65, 'height'), 0.012],
      position: [mul(0.05, sub('index', 1)), mul(0.62, 'height'), 0], rotation: [0, 0, mul(0.25, sub('index', 1))],
    }] },
  ],
  constraints: [],
}

/** A throw folded across the foot of a bed. */
export const throwRecipe: Recipe = {
  version: 1, name: 'Throw', description: 'A folded bed throw.',
  parameters: [p('width', 'Width', 1.6, 0.6, 2.2, { axis: 'x' }), p('depth', 'Depth', 0.5, 0.2, 0.9, { axis: 'z' }), p('height', 'Height', 0.04, 0.01, 0.1, { axis: 'y' })],
  slots: [{ id: 'fabric', label: 'Fabric', color: '#c49a63' }],
  parts: [{ id: 'throw', label: 'Throw', count: 1, shapes: [{ id: 't', primitive: 'roundedBox', slot: 'fabric', radius: 0.015, size: ['width', 'height', 'depth'], position: [0, half('height'), 0] }] }],
  constraints: [],
}

/** A neighbouring compound building seen from the windows: a block with bands of windows. */
export const blockRecipe: Recipe = {
  version: 1, name: 'Building', description: 'A neighbouring residential block.',
  parameters: [p('width', 'Width', 12, 4, 30, { axis: 'x' }), p('depth', 'Depth', 10, 4, 30, { axis: 'z' }), p('height', 'Height', 18, 6, 30, { axis: 'y' }), p('floors', 'Floors', 6, 2, 9, { unit: 'count', step: 1 })],
  slots: [{ id: 'facade', label: 'Facade', color: '#e3d7c3' }, { id: 'glass', label: 'Windows', color: '#6f7d86' }],
  parts: [
    { id: 'mass', label: 'Mass', count: 1, shapes: [{ id: 'mass', primitive: 'box', slot: 'facade', size: ['width', 'height', 'depth'], position: [0, half('height'), 0] }] },
    { id: 'bands', label: 'Window bands', count: 'floors', shapes: [{
      id: 'band', primitive: 'box', slot: 'glass', size: [mul(0.86, 'width'), mul(0.38, div('height', 'floors')), 0.05],
      position: [0, mul(div('height', 'floors'), add('index', 0.55)), add(half('depth'), 0.03)],
    }] },
  ],
  constraints: [],
}

/** A date palm: a tall trunk and a crown of fronds. */
export const palmRecipe: Recipe = {
  version: 1, name: 'Palm', description: 'A date palm.',
  parameters: [p('width', 'Width', 4, 2, 7, { axis: 'x' }), p('depth', 'Depth', 4, 2, 7, { axis: 'z' }), p('height', 'Height', 11, 4, 18, { axis: 'y' })],
  slots: [{ id: 'trunk', label: 'Trunk', color: '#8a7358' }, { id: 'fronds', label: 'Fronds', color: '#5f7240' }],
  parts: [
    { id: 'trunk', label: 'Trunk', count: 1, shapes: [{ id: 'trunk', primitive: 'cylinder', slot: 'trunk', size: [0.45, 'height', 0.45], position: [0, half('height'), 0] }] },
    // Eight slender fronds radiating from the crown and drooping.
    { id: 'fronds', label: 'Fronds', count: 8, shapes: [{
      id: 'frond', primitive: 'roundedBox', slot: 'fronds', radius: 0.04, size: ['width', 0.08, 0.45],
      position: [0, sub('height', 0.35), 0], rotation: [0, mul(0.785, 'index'), -0.38],
    }] },
  ],
  constraints: [],
}

/**
 * A photographic view (app/public/backplates) on a flat panel outside the windows, as
 * architectural visualisation does it. The viewer shows the photo self-lit; `plate` picks which.
 */
export const backplateRecipe: Recipe = {
  version: 1, name: 'View', description: 'A photographic view outside the windows.',
  parameters: [p('width', 'Width', 30, 5, 30, { axis: 'x' }), p('depth', 'Depth', 0.05, 0.02, 0.2, { axis: 'z' }), p('height', 'Height', 20, 3, 30, { axis: 'y' }), p('plate', 'Plate', 0, 0, 1, { unit: 'count', step: 1 })],
  slots: [{ id: 'view', label: 'View', color: '#ffffff' }],
  parts: [{ id: 'v', label: 'View', count: 1, shapes: [{ id: 'v', primitive: 'box', slot: 'view', size: ['width', 'height', 'depth'], position: [0, half('height'), 0] }] }],
  constraints: [],
}

/** The ground a few floors below the apartment. */
export const groundRecipe: Recipe = {
  version: 1, name: 'Ground', description: 'Landscaped compound ground.',
  // Tiled in 30 m squares: the viewer caps any procedural piece at 30 m.
  parameters: [p('width', 'Width', 30, 5, 30, { axis: 'x' }), p('depth', 'Depth', 30, 5, 30, { axis: 'z' }), p('height', 'Height', 0.2, 0.05, 1, { axis: 'y' })],
  slots: [{ id: 'ground', label: 'Ground', color: '#b9b08f' }],
  parts: [{ id: 'g', label: 'Ground', count: 1, shapes: [{ id: 'g', primitive: 'box', slot: 'ground', size: ['width', 'height', 'depth'], position: [0, half('height'), 0] }] }],
  constraints: [],
}

export const DECOR_RECIPES = {
  block: blockRecipe, palm: palmRecipe, ground: groundRecipe, backplate: backplateRecipe,
  curtain: curtainRecipe, cushion: cushionRecipe, plant: plantRecipe, table_lamp: tableLampRecipe, vase: vaseRecipe, throw: throwRecipe,
} as const
export type DecorRecipeId = keyof typeof DECOR_RECIPES
