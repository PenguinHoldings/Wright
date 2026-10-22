/**
 * Decor recipes (docs/archive/REWORK.md §6 — unstyled rooms read as gimmicky): curtains, cushions, a floor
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

/**
 * Bedding for a real bed frame (IKEA sells frames without mattresses, so the model is an empty
 * frame): a mattress, a duvet draping over the sides and foot, a turned-down sheet, pillows
 * against the headboard and square cushions. The origin sits on the frame's slats; the headboard
 * end is −z, like the bed recipe.
 */
export const beddingRecipe: Recipe = {
  version: 1, name: 'Bedding', description: 'Mattress, duvet and pillows for a bed frame.',
  parameters: [
    p('width', 'Width', 1.6, 0.8, 2.2, { axis: 'x' }), p('depth', 'Length', 2.0, 1.8, 2.3, { axis: 'z' }), p('height', 'Height', 0.7, 0.4, 1, { axis: 'y' }),
    p('mattress', 'Mattress', 0.22, 0.12, 0.35), p('pillows', 'Pillows', 2, 1, 4, { unit: 'count', step: 1 }),
  ],
  slots: [{ id: 'linen', label: 'Bedding', color: '#efe9df' }, { id: 'pillows', label: 'Pillows', color: '#e4dccd' }, { id: 'cushions', label: 'Cushions', color: '#d9cbb4' }],
  parts: [
    { id: 'mattress', label: 'Mattress', count: 1, shapes: [{ id: 'm', primitive: 'roundedBox', slot: 'linen', radius: 0.04, size: ['width', 'mattress', sub('depth', 0.04)], position: [0, half('mattress'), 0.02] }] },
    { id: 'duvet', label: 'Duvet', count: 1, shapes: [
      { id: 'top', primitive: 'roundedBox', slot: 'linen', radius: 0.025, size: [add('width', 0.04), 0.06, sub('depth', 0.5)], position: [0, add('mattress', 0.03), 0.25] },
      { id: 'side_l', primitive: 'roundedBox', slot: 'linen', radius: 0.012, size: [0.03, 'mattress', sub('depth', 0.5)], position: [add(half('width'), 0.01), add(half('mattress'), 0.06), 0.25] },
      { id: 'side_r', primitive: 'roundedBox', slot: 'linen', radius: 0.012, size: [0.03, 'mattress', sub('depth', 0.5)], position: [sub(0, add(half('width'), 0.01)), add(half('mattress'), 0.06), 0.25] },
      { id: 'foot', primitive: 'roundedBox', slot: 'linen', radius: 0.012, size: [add('width', 0.04), 'mattress', 0.03], position: [0, add(half('mattress'), 0.06), add(half('depth'), 0.015)] },
      { id: 'fold', primitive: 'roundedBox', slot: 'pillows', radius: 0.035, size: [add('width', 0.03), 0.08, 0.28], position: [0, add('mattress', 0.05), add(mul(-0.5, 'depth'), 0.64)] },
    ] },
    { id: 'pillows', label: 'Pillows', count: 'pillows', shapes: [{
      id: 'pillow', primitive: 'roundedBox', slot: 'pillows', radius: 0.075,
      size: [sub(div(sub('width', 0.08), 'pillows'), 0.03), 0.5, 0.16],
      position: [sub(mul(add('index', 0.5), div(sub('width', 0.08), 'pillows')), half(sub('width', 0.08))), add('mattress', 0.22), add(mul(-0.5, 'depth'), 0.16)],
      rotation: [-0.32, 0, 0],
    }] },
    { id: 'cushions', label: 'Cushions', count: 'pillows', shapes: [{
      id: 'cushion', primitive: 'roundedBox', slot: 'cushions', radius: 0.06, size: [0.42, 0.38, 0.13],
      position: [sub(mul(add('index', 0.5), div(sub('width', 0.08), 'pillows')), half(sub('width', 0.08))), add('mattress', 0.18), add(mul(-0.5, 'depth'), 0.36)],
      rotation: [-0.42, 0, 0],
    }] },
  ],
  constraints: [],
}

/** A cushion (sofa or bed), slightly soft. */
export const cushionRecipe: Recipe = {
  version: 1, name: 'Cushion', description: 'A plump square cushion.',
  parameters: [p('width', 'Width', 0.45, 0.25, 0.8, { axis: 'x' }), p('depth', 'Depth', 0.14, 0.08, 0.3, { axis: 'z' }), p('height', 'Height', 0.45, 0.25, 0.8, { axis: 'y' })],
  slots: [{ id: 'fabric', label: 'Fabric', color: '#c49a63' }],
  // A plump core and a thin seam around its edge (the pinch of a real cushion), leaning back.
  parts: [{ id: 'cushion', label: 'Cushion', count: 1, shapes: [
    { id: 'c', primitive: 'roundedBox', slot: 'fabric', radius: mul(0.48, 'depth'), size: [mul(0.96, 'width'), mul(0.96, 'height'), 'depth'], position: [0, add(half('height'), 0.03), 0], rotation: [-0.26, 0, 0] },
    { id: 'seam', primitive: 'roundedBox', slot: 'fabric', radius: 0.008, size: ['width', 'height', 0.02], position: [0, add(half('height'), 0.03), 0], rotation: [-0.26, 0, 0] },
  ] }],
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
  parameters: [p('width', 'Width', 1.6, 0.6, 2.4, { axis: 'x' }), p('depth', 'Depth', 0.5, 0.2, 0.9, { axis: 'z' }), p('height', 'Height', 0.04, 0.01, 0.1, { axis: 'y' }), p('drape', 'Drape', 0.3, 0.02, 0.5)],
  slots: [{ id: 'fabric', label: 'Fabric', color: '#c49a63' }],
  // Across the bed and falling over both sides, with a softer rolled fold along one edge.
  parts: [{ id: 'throw', label: 'Throw', count: 1, shapes: [
    { id: 't', primitive: 'roundedBox', slot: 'fabric', radius: 0.012, size: ['width', 'height', 'depth'], position: [0, add('drape', half('height')), 0] },
    { id: 'l', primitive: 'roundedBox', slot: 'fabric', radius: 0.008, size: [0.02, add('drape', 'height'), mul(0.94, 'depth')], position: [half('width'), half(add('drape', 'height')), 0] },
    { id: 'r', primitive: 'roundedBox', slot: 'fabric', radius: 0.008, size: [0.02, add('drape', 'height'), mul(0.94, 'depth')], position: [mul(-0.5, 'width'), half(add('drape', 'height')), 0] },
    { id: 'fold', primitive: 'roundedBox', slot: 'fabric', radius: 0.028, size: [add('width', 0.01), 0.06, 0.1], position: [0, add('drape', 0.03), sub(half('depth'), 0.05)] },
  ] }],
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

/** A wall-hung WC with a concealed cistern's flush plate: its back sits against the wall (−z). */
export const wcRecipe: Recipe = {
  version: 1, name: 'WC', description: 'A wall-hung WC.',
  parameters: [p('width', 'Width', 0.38, 0.34, 0.45, { axis: 'x' }), p('depth', 'Depth', 0.55, 0.48, 0.62, { axis: 'z' }), p('height', 'Height', 1.1, 0.9, 1.2, { axis: 'y' })],
  slots: [{ id: 'ceramic', label: 'Ceramic', color: '#f4f2ee' }, { id: 'metal', label: 'Flush plate', color: '#c8c8c6', finish: 'metal' }],
  parts: [
    { id: 'bowl', label: 'Bowl', count: 1, shapes: [
      { id: 'bowl', primitive: 'roundedBox', slot: 'ceramic', radius: 0.1, size: ['width', 0.3, sub('depth', 0.08)], position: [0, 0.29, 0.04] },
      { id: 'back', primitive: 'roundedBox', slot: 'ceramic', radius: 0.04, size: [mul(0.85, 'width'), 0.34, 0.12], position: [0, 0.3, sub(mul(-0.5, 'depth'), -0.06)] },
      { id: 'seat', primitive: 'roundedBox', slot: 'ceramic', radius: 0.012, size: [add('width', 0.01), 0.03, sub('depth', 0.06)], position: [0, 0.455, 0.03] },
    ] },
    { id: 'plate', label: 'Flush plate', count: 1, shapes: [{ id: 'plate', primitive: 'roundedBox', slot: 'metal', radius: 0.004, size: [0.24, 0.16, 0.012], position: [0, 1.0, add(mul(-0.5, 'depth'), 0.006)] }] },
  ],
  constraints: [],
}

/**
 * A walk-in shower in a corner: tray, frameless glass on the two open sides, a rain head and a
 * mixer. Its back (−z) and left (−x) sides sit against the walls.
 */
export const showerRecipe: Recipe = {
  version: 1, name: 'Shower', description: 'A walk-in shower with glass screens.',
  parameters: [p('width', 'Width', 0.9, 0.8, 1.4, { axis: 'x' }), p('depth', 'Depth', 0.9, 0.8, 1.4, { axis: 'z' }), p('height', 'Height', 2.0, 1.9, 2.2, { axis: 'y' })],
  slots: [{ id: 'ceramic', label: 'Tray', color: '#f1eee8' }, { id: 'glazing', label: 'Glass', color: '#e6eef0' }, { id: 'metal', label: 'Fittings', color: '#bfbfbd', finish: 'metal' }],
  parts: [
    { id: 'tray', label: 'Tray', count: 1, shapes: [{ id: 'tray', primitive: 'roundedBox', slot: 'ceramic', radius: 0.01, size: ['width', 0.04, 'depth'], position: [0, 0.02, 0] }] },
    { id: 'glass', label: 'Glass', count: 1, shapes: [
      // The front screen stops short, leaving the walk-in opening.
      { id: 'front', primitive: 'box', slot: 'glazing', size: [mul(0.62, 'width'), sub('height', 0.04), 0.008], position: [mul(-0.19, 'width'), add(0.04, half(sub('height', 0.04))), sub(half('depth'), 0.004)] },
      { id: 'side', primitive: 'box', slot: 'glazing', size: [0.008, sub('height', 0.04), 'depth'], position: [sub(half('width'), 0.004), add(0.04, half(sub('height', 0.04))), 0] },
    ] },
    { id: 'fittings', label: 'Fittings', count: 1, shapes: [
      { id: 'bar', primitive: 'box', slot: 'metal', size: [0.015, 0.015, 'depth'], position: [sub(half('width'), 0.004), 'height', 0] },
      { id: 'head', primitive: 'cylinder', slot: 'metal', size: [0.25, 0.012, 0.25], position: [0, sub('height', 0.1), add(mul(-0.5, 'depth'), 0.3)] },
      { id: 'arm', primitive: 'box', slot: 'metal', size: [0.018, 0.018, 0.3], position: [0, sub('height', 0.08), add(mul(-0.5, 'depth'), 0.15)] },
      { id: 'mixer', primitive: 'cylinder', slot: 'metal', size: [0.07, 0.05, 0.07], position: [0, 1.1, add(mul(-0.5, 'depth'), 0.025)], rotation: [1.5708, 0, 0] },
    ] },
  ],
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

/** A wall moulding frame: four slim rails standing proud of the wall, painted the wall colour. */
export const mouldingRecipe: Recipe = {
  version: 1, name: 'Moulding', description: 'A rectangular wall moulding frame.',
  parameters: [p('width', 'Width', 1, 0.3, 3, { axis: 'x' }), p('depth', 'Depth', 0.02, 0.01, 0.05, { axis: 'z' }), p('height', 'Height', 1.8, 0.3, 3.2, { axis: 'y' }), p('rail', 'Rail', 0.04, 0.02, 0.08)],
  slots: [{ id: 'moulding', label: 'Moulding', color: '#f1ece3' }],
  parts: [{ id: 'frame', label: 'Frame', count: 1, shapes: [
    { id: 'top', primitive: 'roundedBox', slot: 'moulding', radius: 0.006, size: ['width', 'rail', 'depth'], position: [0, sub('height', half('rail')), half('depth')] },
    { id: 'bottom', primitive: 'roundedBox', slot: 'moulding', radius: 0.006, size: ['width', 'rail', 'depth'], position: [0, half('rail'), half('depth')] },
    { id: 'left', primitive: 'roundedBox', slot: 'moulding', radius: 0.006, size: ['rail', 'height', 'depth'], position: [sub(half('rail'), half('width')), half('height'), half('depth')] },
    { id: 'right', primitive: 'roundedBox', slot: 'moulding', radius: 0.006, size: ['rail', 'height', 'depth'], position: [sub(half('width'), half('rail')), half('height'), half('depth')] },
  ] }],
  constraints: [],
}

/**
 * A built-in bathtub along a wall: a floor and four walls (so it is hollow, not a block), a deck
 * mixer at the head. Its back (−z) long side sits against the wall.
 */
export const bathtubRecipe: Recipe = {
  version: 1, name: 'Bathtub', description: 'A built-in bathtub with a mixer.',
  parameters: [p('width', 'Length', 1.7, 1.4, 1.9, { axis: 'x' }), p('depth', 'Width', 0.75, 0.65, 0.9, { axis: 'z' }), p('height', 'Height', 0.56, 0.45, 0.65, { axis: 'y' }), p('wall', 'Wall', 0.07, 0.04, 0.1)],
  slots: [{ id: 'ceramic', label: 'Tub', color: '#f4f2ee' }, { id: 'metal', label: 'Fittings', color: '#bfbfbd', finish: 'metal' }],
  parts: [
    { id: 'shell', label: 'Shell', count: 1, shapes: [
      { id: 'floor', primitive: 'roundedBox', slot: 'ceramic', radius: 0.01, size: ['width', 0.14, 'depth'], position: [0, 0.07, 0] },
      { id: 'back', primitive: 'roundedBox', slot: 'ceramic', radius: 0.02, size: ['width', 'height', 'wall'], position: [0, half('height'), sub(half('wall'), half('depth'))] },
      { id: 'front', primitive: 'roundedBox', slot: 'ceramic', radius: 0.02, size: ['width', 'height', 'wall'], position: [0, half('height'), sub(half('depth'), half('wall'))] },
      { id: 'head', primitive: 'roundedBox', slot: 'ceramic', radius: 0.02, size: ['wall', 'height', 'depth'], position: [sub(half('wall'), half('width')), half('height'), 0] },
      { id: 'foot', primitive: 'roundedBox', slot: 'ceramic', radius: 0.02, size: ['wall', 'height', 'depth'], position: [sub(half('width'), half('wall')), half('height'), 0] },
    ] },
    { id: 'fittings', label: 'Fittings', count: 1, shapes: [
      { id: 'mixer', primitive: 'cylinder', slot: 'metal', size: [0.035, 0.2, 0.035], position: [add(mul(-0.5, 'width'), 0.035), add('height', 0.1), 0] },
      { id: 'spout', primitive: 'box', slot: 'metal', size: [0.16, 0.025, 0.03], position: [add(mul(-0.5, 'width'), 0.11), add('height', 0.19), 0] },
    ] },
  ],
  constraints: [],
}

/** A television on the wall: a slim dark case and a glossy screen, hung by its lower edge. */
export const tvRecipe: Recipe = {
  version: 1, name: 'Television', description: 'A wall-mounted flat screen.',
  parameters: [p('width', 'Width', 1.23, 0.7, 2.0, { axis: 'x' }), p('depth', 'Depth', 0.05, 0.03, 0.1, { axis: 'z' }), p('height', 'Height', 0.71, 0.4, 1.2, { axis: 'y' })],
  slots: [{ id: 'frame', label: 'Case', color: '#141416' }, { id: 'screen', label: 'Screen', color: '#07080a' }],
  parts: [{ id: 'set', label: 'Set', count: 1, shapes: [
    { id: 'case', primitive: 'roundedBox', slot: 'frame', radius: 0.008, size: ['width', 'height', 'depth'], position: [0, half('height'), half('depth')] },
    { id: 'screen', primitive: 'box', slot: 'screen', size: [sub('width', 0.02), sub('height', 0.02), 0.004], position: [0, half('height'), add('depth', 0.002)] },
  ] }],
  constraints: [],
}

export const DECOR_RECIPES = {
  block: blockRecipe, palm: palmRecipe, ground: groundRecipe, backplate: backplateRecipe, wc: wcRecipe, shower: showerRecipe, bedding: beddingRecipe,
  curtain: curtainRecipe, cushion: cushionRecipe, plant: plantRecipe, table_lamp: tableLampRecipe, vase: vaseRecipe, throw: throwRecipe, moulding: mouldingRecipe, tv: tvRecipe, bathtub: bathtubRecipe,
} as const
export type DecorRecipeId = keyof typeof DECOR_RECIPES
