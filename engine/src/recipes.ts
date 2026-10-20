/**
 * Procedural furniture recipes — stand-in geometry for every furniture slot.
 *
 * These are Pascal `procedural-item` recipes (see @pascal-app/core/procedural-items) written as
 * plain data so the engine stays framework-free. A recipe is a small parametric model: boxes,
 * rounded boxes and cylinders sized by expressions over named parameters, grouped into colour
 * slots. Each catalog entry picks a recipe, sets its parameters from the product's dimensions,
 * and colours its slots from the look palette. Local axes: x = width, y = up, z = depth, the
 * front faces +z, the footprint is centred on the origin and sits on y = 0.
 *
 * `app/viewer` validates every recipe against Pascal's real parser in its tests.
 */
import { DECOR_RECIPES } from './decor-recipes'

export type Expr =
  | number
  | string
  | { op: 'add' | 'sub' | 'mul' | 'div' | 'min' | 'max'; args: Expr[] }
  | { op: 'floor' | 'ceil' | 'round' | 'abs'; args: [Expr] }
  | { op: 'mod'; args: [Expr, Expr] }

export interface RecipeParameter {
  id: string
  label: string
  default: number
  min: number
  max: number
  step: number
  unit: 'm' | 'count' | 'rad'
  axis?: 'x' | 'y' | 'z'
}

export interface RecipeShape {
  id: string
  primitive: 'box' | 'roundedBox' | 'cylinder'
  slot: string
  size: [Expr, Expr, Expr]
  position: [Expr, Expr, Expr]
  rotation?: [Expr, Expr, Expr]
  radius?: Expr
  support?: boolean
}

export interface Recipe {
  version: 1
  name: string
  description: string
  parameters: RecipeParameter[]
  slots: { id: string; label: string; color: string; finish?: 'wood' | 'glass' | 'metal' }[]
  parts: { id: string; label: string; count: Expr; shapes: RecipeShape[] }[]
  constraints: { left: Expr; relation: 'lte' | 'gte'; right: Expr; message: string }[]
}

const add = (...args: Expr[]): Expr => ({ op: 'add', args })
const sub = (...args: Expr[]): Expr => ({ op: 'sub', args })
const mul = (...args: Expr[]): Expr => ({ op: 'mul', args })
const div = (...args: Expr[]): Expr => ({ op: 'div', args })
const mod = (a: Expr, b: Expr): Expr => ({ op: 'mod', args: [a, b] })
const floor = (a: Expr): Expr => ({ op: 'floor', args: [a] })
const half = (e: Expr): Expr => div(e, 2)
const min = (...args: Expr[]): Expr => ({ op: 'min', args })
/** A rounding radius that can never exceed half the shape's smallest side (Pascal rejects that). */
const soft = (radius: Expr, size: [Expr, Expr, Expr]): Expr => min(radius, ...size.map((x) => mul(0.49, x)))

const p = (id: string, label: string, value: number, min: number, maxV: number, step = 0.01, extra: Partial<RecipeParameter> = {}): RecipeParameter => ({
  id, label, default: value, min, max: maxV, step, unit: 'm', ...extra,
})

/** Four legs at the corners of a w×d footprint, inset by `inset`. Index 0..3. */
function cornerLegs(slot: string, w: Expr, d: Expr, legH: Expr, inset: Expr, thick: Expr, primitive: 'box' | 'cylinder' = 'cylinder'): RecipeShape {
  return {
    id: 'leg',
    primitive,
    slot,
    size: [thick, legH, thick],
    position: [
      mul(sub(mod('index', 2), 0.5), sub(w, mul(2, inset))),
      half(legH),
      mul(sub(floor(div('index', 2)), 0.5), sub(d, mul(2, inset))),
    ],
  }
}

// ─── Seating ───────────────────────────────────────────────────────────────

/** Sofa / armchair / lounge chair: base, back, two arms, N seat cushions, four legs. */
export const sofaRecipe: Recipe = {
  version: 1,
  name: 'Sofa',
  description: 'Upholstered seating with arms, back, seat cushions and legs.',
  parameters: [
    p('width', 'Width', 2.4, 0.6, 4.2, 0.01, { axis: 'x' }),
    p('depth', 'Depth', 0.95, 0.6, 1.3, 0.01, { axis: 'z' }),
    p('height', 'Back height', 0.78, 0.55, 1.2, 0.01, { axis: 'y' }),
    p('seat', 'Seat height', 0.42, 0.3, 0.55),
    p('legs', 'Leg height', 0.1, 0.02, 0.25),
    p('arm', 'Arm width', 0.18, 0.06, 0.35),
    p('arm_h', 'Arm height', 0.6, 0.35, 0.9),
    p('back', 'Back depth', 0.22, 0.12, 0.4),
    p('round', 'Softness', 0.05, 0.005, 0.12),
    p('seats', 'Cushions', 3, 1, 4, 1, { unit: 'count' }),
  ],
  slots: [
    { id: 'upholstery', label: 'Upholstery', color: '#d9cfc0' },
    { id: 'cushions', label: 'Cushions', color: '#e4dccd' },
    { id: 'legs', label: 'Legs', color: '#6b4a35', finish: 'wood' },
  ],
  parts: [
    { id: 'base', label: 'Base', count: 1, shapes: [{
      id: 'base', primitive: 'roundedBox', slot: 'upholstery', radius: 'round',
      size: ['width', sub('seat', 'legs', 0.08), 'depth'],
      position: [0, add('legs', half(sub('seat', 'legs', 0.08))), 0],
    }] },
    { id: 'back', label: 'Back', count: 1, shapes: [{
      id: 'back', primitive: 'roundedBox', slot: 'upholstery', radius: 'round',
      size: [sub('width', mul(2, 'arm'), -0.02), sub('height', 'legs'), 'back'],
      position: [0, add('legs', half(sub('height', 'legs'))), add(half(mul(-1, 'depth')), half('back'))],
    }] },
    { id: 'arms', label: 'Arms', count: 2, shapes: [{
      id: 'arm', primitive: 'roundedBox', slot: 'upholstery', radius: 'round',
      size: ['arm', sub('arm_h', 'legs'), 'depth'],
      position: [mul(sub('index', 0.5), sub('width', 'arm')), add('legs', half(sub('arm_h', 'legs'))), 0],
    }] },
    { id: 'cushions', label: 'Seat cushions', count: 'seats', shapes: [{
      id: 'cushion', primitive: 'roundedBox', slot: 'cushions', radius: 'round', support: false,
      size: [sub(div(sub('width', mul(2, 'arm')), 'seats'), 0.02), 0.12, sub('depth', 'back', 0.04)],
      position: [
        sub(mul(add('index', 0.5), div(sub('width', mul(2, 'arm')), 'seats')), half(sub('width', mul(2, 'arm')))),
        sub('seat', 0.06),
        half('back'),
      ],
    }] },
    { id: 'legs', label: 'Legs', count: 4, shapes: [cornerLegs('legs', 'width', 'depth', 'legs', 0.08, 0.045)] },
  ],
  constraints: [
    { left: mul(2, 'arm'), relation: 'lte', right: sub('width', 0.3), message: 'Arms leave no seat' },
    { left: 'seat', relation: 'lte', right: 'height', message: 'Seat above back' },
  ],
}

/** Dining / desk chair: seat, back, four legs. */
export const chairRecipe: Recipe = {
  version: 1,
  name: 'Chair',
  description: 'An upholstered dining chair.',
  parameters: [
    p('width', 'Width', 0.5, 0.38, 0.7, 0.01, { axis: 'x' }),
    p('depth', 'Depth', 0.55, 0.4, 0.7, 0.01, { axis: 'z' }),
    p('height', 'Back height', 0.88, 0.7, 1.1, 0.01, { axis: 'y' }),
    p('seat', 'Seat height', 0.47, 0.4, 0.52),
    p('round', 'Softness', 0.03, 0.005, 0.06),
  ],
  slots: [
    { id: 'upholstery', label: 'Upholstery', color: '#d9cfc0' },
    { id: 'frame', label: 'Frame', color: '#6b4a35', finish: 'wood' },
  ],
  parts: [
    { id: 'seat', label: 'Seat', count: 1, shapes: [{
      id: 'seat', primitive: 'roundedBox', slot: 'upholstery', radius: 'round',
      size: ['width', 0.08, 'depth'], position: [0, sub('seat', 0.04), 0],
    }] },
    { id: 'back', label: 'Back', count: 1, shapes: [{
      id: 'back', primitive: 'roundedBox', slot: 'upholstery', radius: 'round',
      size: [sub('width', 0.04), sub('height', 'seat'), 0.07],
      position: [0, add('seat', half(sub('height', 'seat'))), add(half(mul(-1, 'depth')), 0.035)],
    }] },
    { id: 'legs', label: 'Legs', count: 4, shapes: [cornerLegs('frame', 'width', 'depth', sub('seat', 0.08), 0.04, 0.035, 'box')] },
  ],
  constraints: [],
}

// ─── Tables ────────────────────────────────────────────────────────────────

/** Rectangular / oval table: top + four legs. Used for coffee, side, dining, desk, console. */
export const tableRecipe: Recipe = {
  version: 1,
  name: 'Table',
  description: 'A table with a solid top and four legs.',
  parameters: [
    p('width', 'Width', 1.2, 0.3, 3.2, 0.01, { axis: 'x' }),
    p('depth', 'Depth', 0.7, 0.3, 1.4, 0.01, { axis: 'z' }),
    p('height', 'Height', 0.45, 0.3, 1.0, 0.01, { axis: 'y' }),
    p('top', 'Top thickness', 0.04, 0.015, 0.12),
    p('leg', 'Leg size', 0.05, 0.02, 0.12),
    p('inset', 'Leg inset', 0.06, 0.02, 0.3),
    p('round', 'Edge radius', 0.01, 0.002, 0.05),
  ],
  slots: [
    { id: 'top', label: 'Top', color: '#c9a97e', finish: 'wood' },
    { id: 'base', label: 'Base', color: '#3b3833' },
  ],
  parts: [
    { id: 'top', label: 'Top', count: 1, shapes: [{
      id: 'top', primitive: 'roundedBox', slot: 'top', radius: 'round', support: true,
      size: ['width', 'top', 'depth'], position: [0, sub('height', half('top')), 0],
    }] },
    { id: 'legs', label: 'Legs', count: 4, shapes: [cornerLegs('base', 'width', 'depth', sub('height', 'top'), 'inset', 'leg', 'box')] },
  ],
  constraints: [],
}

/** Round table / pedestal: cylinder top, central column, foot. */
export const roundTableRecipe: Recipe = {
  version: 1,
  name: 'Round table',
  description: 'A round table on a central pedestal.',
  parameters: [
    p('width', 'Diameter', 0.9, 0.3, 1.8, 0.01, { axis: 'x' }),
    p('depth', 'Depth', 0.9, 0.3, 1.8, 0.01, { axis: 'z' }),
    p('height', 'Height', 0.4, 0.3, 0.8, 0.01, { axis: 'y' }),
    p('top', 'Top thickness', 0.05, 0.015, 0.15),
    p('column', 'Column diameter', 0.35, 0.06, 0.9),
  ],
  slots: [
    { id: 'top', label: 'Top', color: '#e7e2da' },
    { id: 'base', label: 'Base', color: '#8a6a45' },
  ],
  parts: [
    { id: 'top', label: 'Top', count: 1, shapes: [{
      id: 'top', primitive: 'cylinder', slot: 'top', support: true,
      size: ['width', 'top', 'depth'], position: [0, sub('height', half('top')), 0],
    }] },
    { id: 'column', label: 'Column', count: 1, shapes: [{
      id: 'column', primitive: 'cylinder', slot: 'base',
      size: ['column', sub('height', 'top'), 'column'], position: [0, half(sub('height', 'top')), 0],
    }] },
  ],
  constraints: [
    { left: 'column', relation: 'lte', right: 'width', message: 'Column wider than top' },
  ],
}

// ─── Storage ───────────────────────────────────────────────────────────────

/** Case goods: sideboard, media unit, dresser, nightstand, wardrobe, vanity. */
export const cabinetRecipe: Recipe = {
  version: 1,
  name: 'Cabinet',
  description: 'A cabinet body with door fronts, a top and a plinth.',
  parameters: [
    p('width', 'Width', 1.8, 0.35, 3.2, 0.01, { axis: 'x' }),
    p('depth', 'Depth', 0.45, 0.3, 0.7, 0.01, { axis: 'z' }),
    p('height', 'Height', 0.78, 0.4, 2.6, 0.01, { axis: 'y' }),
    p('plinth', 'Plinth height', 0.08, 0.02, 0.4),
    p('top', 'Top thickness', 0.03, 0.01, 0.08),
    p('doors', 'Fronts', 3, 1, 6, 1, { unit: 'count' }),
  ],
  slots: [
    { id: 'body', label: 'Body', color: '#c9a97e', finish: 'wood' },
    { id: 'fronts', label: 'Fronts', color: '#d8cfc3' },
    { id: 'top', label: 'Top', color: '#e7e2da' },
    { id: 'plinth', label: 'Plinth', color: '#3b3833' },
  ],
  parts: [
    { id: 'plinth', label: 'Plinth', count: 1, shapes: [{
      id: 'plinth', primitive: 'box', slot: 'plinth',
      size: [sub('width', 0.06), 'plinth', sub('depth', 0.06)], position: [0, half('plinth'), -0.01],
    }] },
    { id: 'body', label: 'Body', count: 1, shapes: [{
      id: 'body', primitive: 'box', slot: 'body',
      size: ['width', sub('height', 'plinth', 'top'), sub('depth', 0.02)],
      position: [0, add('plinth', half(sub('height', 'plinth', 'top'))), -0.01],
    }] },
    { id: 'top', label: 'Top', count: 1, shapes: [{
      id: 'top', primitive: 'box', slot: 'top', support: true,
      size: [add('width', 0.01), 'top', 'depth'], position: [0, sub('height', half('top')), 0],
    }] },
    { id: 'fronts', label: 'Fronts', count: 'doors', shapes: [{
      id: 'front', primitive: 'box', slot: 'fronts',
      size: [sub(div('width', 'doors'), 0.008), sub('height', 'plinth', 'top', 0.02), 0.02],
      position: [
        sub(mul(add('index', 0.5), div('width', 'doors')), half('width')),
        add('plinth', half(sub('height', 'plinth', 'top'))),
        sub(half('depth'), 0.01),
      ],
    }] },
  ],
  constraints: [
    { left: add('plinth', 'top', 0.1), relation: 'lte', right: 'height', message: 'Too short for a body' },
  ],
}

// ─── Beds ──────────────────────────────────────────────────────────────────

export const bedRecipe: Recipe = {
  version: 1,
  name: 'Bed',
  description: 'An upholstered bed with headboard, bedding and pillows.',
  parameters: [
    p('width', 'Width', 1.8, 0.9, 2.2, 0.01, { axis: 'x' }),
    p('depth', 'Length', 2.15, 1.9, 2.5, 0.01, { axis: 'z' }),
    p('height', 'Headboard height', 1.15, 0.8, 1.6, 0.01, { axis: 'y' }),
    p('frame', 'Frame height', 0.32, 0.18, 0.5),
    p('round', 'Softness', 0.04, 0.005, 0.1),
    p('pillows', 'Pillows', 2, 1, 4, 1, { unit: 'count' }),
  ],
  slots: [
    { id: 'frame', label: 'Frame', color: '#c9a97e', finish: 'wood' },
    { id: 'headboard', label: 'Headboard', color: '#d9cbb4' },
    { id: 'linen', label: 'Bedding', color: '#efe9df' },
    { id: 'pillows', label: 'Pillows', color: '#e4dccd' },
  ],
  parts: [
    { id: 'frame', label: 'Frame', count: 1, shapes: [{
      id: 'frame', primitive: 'roundedBox', slot: 'frame', radius: 0.02,
      size: ['width', 'frame', sub('depth', 0.08)], position: [0, half('frame'), 0.04],
    }] },
    { id: 'headboard', label: 'Headboard', count: 1, shapes: [{
      id: 'headboard', primitive: 'roundedBox', slot: 'headboard', radius: 'round',
      size: [add('width', 0.06), 'height', 0.1], position: [0, half('height'), add(half(mul(-1, 'depth')), 0.05)],
    }] },
    { id: 'mattress', label: 'Mattress', count: 1, shapes: [{
      id: 'mattress', primitive: 'roundedBox', slot: 'linen', radius: 'round', support: true,
      size: [sub('width', 0.04), 0.24, sub('depth', 0.14)], position: [0, add('frame', 0.12), 0.06],
    }] },
    // A made bed: the duvet covers the mattress from the foot to a turned-down sheet and drapes
    // over the sides and foot, as bedding does — a bare slab reads as a toy.
    { id: 'duvet', label: 'Duvet', count: 1, shapes: [
      { id: 'top', primitive: 'roundedBox', slot: 'linen', radius: 0.025,
        size: [add('width', 0.04), 0.06, sub('depth', 0.6)], position: [0, add('frame', 0.27), 0.3] },
      { id: 'side_l', primitive: 'roundedBox', slot: 'linen', radius: 0.012,
        size: [0.03, 0.28, sub('depth', 0.6)], position: [add(half('width'), 0.01), add('frame', 0.16), 0.3] },
      { id: 'side_r', primitive: 'roundedBox', slot: 'linen', radius: 0.012,
        size: [0.03, 0.28, sub('depth', 0.6)], position: [sub(0, add(half('width'), 0.01)), add('frame', 0.16), 0.3] },
      { id: 'foot', primitive: 'roundedBox', slot: 'linen', radius: 0.012,
        size: [add('width', 0.04), 0.28, 0.03], position: [0, add('frame', 0.16), add(half('depth'), 0.005)] },
      // The folded-back top edge, showing the sheet.
      { id: 'fold', primitive: 'roundedBox', slot: 'pillows', radius: 0.035,
        size: [add('width', 0.03), 0.08, 0.28], position: [0, add('frame', 0.29), add(half(mul(-1, 'depth')), 0.72)] },
    ] },
    { id: 'pillows', label: 'Pillows', count: 'pillows', shapes: [{
      // Standing against the headboard, leaning back.
      id: 'pillow', primitive: 'roundedBox', slot: 'pillows', radius: 0.075,
      size: [sub(div(sub('width', 0.12), 'pillows'), 0.03), 0.5, 0.16],
      position: [
        sub(mul(add('index', 0.5), div(sub('width', 0.12), 'pillows')), half(sub('width', 0.12))),
        add('frame', 0.46),
        add(half(mul(-1, 'depth')), 0.24),
      ],
      rotation: [-0.32, 0, 0],
    }] },
    { id: 'shams', label: 'Cushions', count: 'pillows', shapes: [{
      // A smaller square cushion in front of each pillow, in the headboard's fabric.
      id: 'sham', primitive: 'roundedBox', slot: 'headboard', radius: 0.06,
      size: [0.42, 0.38, 0.13],
      position: [
        sub(mul(add('index', 0.5), div(sub('width', 0.12), 'pillows')), half(sub('width', 0.12))),
        add('frame', 0.42),
        add(half(mul(-1, 'depth')), 0.44),
      ],
      rotation: [-0.42, 0, 0],
    }] },
  ],
  constraints: [],
}

// ─── Soft goods, lighting, wall pieces ─────────────────────────────────────

export const rugRecipe: Recipe = {
  version: 1,
  name: 'Rug',
  description: 'A flat rug with a border.',
  parameters: [
    p('width', 'Width', 2.4, 0.6, 5, 0.01, { axis: 'x' }),
    p('depth', 'Depth', 1.7, 0.6, 4, 0.01, { axis: 'z' }),
    p('height', 'Pile', 0.012, 0.004, 0.03, 0.001, { axis: 'y' }),
    p('border', 'Border', 0.1, 0.02, 0.4),
  ],
  slots: [
    { id: 'border', label: 'Border', color: '#b8a98f' },
    { id: 'field', label: 'Field', color: '#e4dccd' },
  ],
  parts: [
    { id: 'border', label: 'Border', count: 1, shapes: [{
      id: 'border', primitive: 'box', slot: 'border', size: ['width', 'height', 'depth'], position: [0, half('height'), 0],
    }] },
    { id: 'field', label: 'Field', count: 1, shapes: [{
      id: 'field', primitive: 'box', slot: 'field',
      size: [sub('width', mul(2, 'border')), 0.002, sub('depth', mul(2, 'border'))],
      position: [0, add('height', 0.001), 0],
    }] },
  ],
  constraints: [],
}

/** Pendant: cord + shade. The item is placed at ceiling height minus `drop`. */
export const pendantRecipe: Recipe = {
  version: 1,
  name: 'Pendant',
  description: 'A pendant light: a cord and a shade.',
  parameters: [
    p('width', 'Shade diameter', 0.55, 0.15, 1.6, 0.01, { axis: 'x' }),
    p('depth', 'Shade depth', 0.55, 0.15, 1.6, 0.01, { axis: 'z' }),
    p('height', 'Drop', 0.9, 0.2, 1.5, 0.01, { axis: 'y' }),
    p('shade', 'Shade height', 0.3, 0.05, 0.8),
  ],
  slots: [
    { id: 'shade', label: 'Shade', color: '#e4dccd' },
    { id: 'cord', label: 'Cord', color: '#3b3833', finish: 'metal' },
  ],
  parts: [
    { id: 'cord', label: 'Cord', count: 1, shapes: [{
      id: 'cord', primitive: 'cylinder', slot: 'cord',
      size: [0.012, sub('height', 'shade'), 0.012], position: [0, add('shade', half(sub('height', 'shade'))), 0],
    }] },
    { id: 'shade', label: 'Shade', count: 1, shapes: [{
      id: 'shade', primitive: 'cylinder', slot: 'shade', size: ['width', 'shade', 'depth'], position: [0, half('shade'), 0],
    }] },
  ],
  constraints: [
    { left: 'shade', relation: 'lte', right: 'height', message: 'Shade longer than drop' },
  ],
}

export const floorLampRecipe: Recipe = {
  version: 1,
  name: 'Floor lamp',
  description: 'A floor lamp: base, pole and shade.',
  parameters: [
    p('width', 'Shade diameter', 0.45, 0.2, 0.9, 0.01, { axis: 'x' }),
    p('depth', 'Shade depth', 0.45, 0.2, 0.9, 0.01, { axis: 'z' }),
    p('height', 'Height', 1.6, 1.0, 2.0, 0.01, { axis: 'y' }),
    p('shade', 'Shade height', 0.32, 0.1, 0.6),
  ],
  slots: [
    { id: 'shade', label: 'Shade', color: '#efe9df' },
    { id: 'metal', label: 'Metal', color: '#b08d57', finish: 'metal' },
  ],
  parts: [
    { id: 'base', label: 'Base', count: 1, shapes: [{
      id: 'base', primitive: 'cylinder', slot: 'metal', size: [0.3, 0.03, 0.3], position: [0, 0.015, 0],
    }] },
    { id: 'pole', label: 'Pole', count: 1, shapes: [{
      id: 'pole', primitive: 'cylinder', slot: 'metal',
      size: [0.025, sub('height', 'shade'), 0.025], position: [0, half(sub('height', 'shade')), 0],
    }] },
    { id: 'shade', label: 'Shade', count: 1, shapes: [{
      id: 'shade', primitive: 'cylinder', slot: 'shade',
      size: ['width', 'shade', 'depth'], position: [0, sub('height', half('shade')), 0],
    }] },
  ],
  constraints: [],
}

/** Wall panel: mirror or artwork with a frame; its back sits against the wall (z = -depth/2). */
export const wallPanelRecipe: Recipe = {
  version: 1,
  name: 'Wall panel',
  description: 'A framed mirror or artwork hung on a wall.',
  parameters: [
    p('width', 'Width', 1.2, 0.3, 3, 0.01, { axis: 'x' }),
    p('depth', 'Depth', 0.04, 0.02, 0.1, 0.005, { axis: 'z' }),
    p('height', 'Height', 0.9, 0.3, 2.2, 0.01, { axis: 'y' }),
    p('frame', 'Frame', 0.03, 0.005, 0.12),
  ],
  slots: [
    { id: 'frame', label: 'Frame', color: '#8a6a45' },
    { id: 'panel', label: 'Panel', color: '#cfd6d8' },
  ],
  parts: [
    { id: 'frame', label: 'Frame', count: 1, shapes: [{
      id: 'frame', primitive: 'box', slot: 'frame', size: ['width', 'height', 'depth'], position: [0, half('height'), 0],
    }] },
    { id: 'panel', label: 'Panel', count: 1, shapes: [{
      id: 'panel', primitive: 'box', slot: 'panel',
      size: [sub('width', mul(2, 'frame')), sub('height', mul(2, 'frame')), 0.004],
      position: [0, half('height'), add(half('depth'), 0.002)],
    }] },
  ],
  constraints: [
    { left: mul(2, 'frame'), relation: 'lte', right: sub('width', 0.1), message: 'Frame too wide' },
  ],
}

/** Clamp every rounded box's radius so no parameter combination can make Pascal reject it. */
function softened(recipe: Recipe): Recipe {
  return {
    ...recipe,
    parts: recipe.parts.map((part) => ({
      ...part,
      shapes: part.shapes.map((shape) =>
        shape.primitive === 'roundedBox' ? { ...shape, radius: soft(shape.radius ?? 0.02, shape.size) } : shape),
    })),
  }
}

export const RECIPES = {
  sofa: softened(sofaRecipe),
  chair: softened(chairRecipe),
  table: softened(tableRecipe),
  round_table: softened(roundTableRecipe),
  cabinet: softened(cabinetRecipe),
  bed: softened(bedRecipe),
  rug: softened(rugRecipe),
  pendant: softened(pendantRecipe),
  floor_lamp: softened(floorLampRecipe),
  wall_panel: softened(wallPanelRecipe),
  // Styling (decor-recipes.ts): never catalog products, only scene decor.
  curtain: softened(DECOR_RECIPES.curtain),
  cushion: softened(DECOR_RECIPES.cushion),
  plant: softened(DECOR_RECIPES.plant),
  table_lamp: softened(DECOR_RECIPES.table_lamp),
  vase: softened(DECOR_RECIPES.vase),
  throw: softened(DECOR_RECIPES.throw),
  tv: softened(DECOR_RECIPES.tv),
  bathtub: softened(DECOR_RECIPES.bathtub),
  block: softened(DECOR_RECIPES.block),
  palm: softened(DECOR_RECIPES.palm),
  ground: softened(DECOR_RECIPES.ground),
  backplate: softened(DECOR_RECIPES.backplate),
  wc: softened(DECOR_RECIPES.wc),
  shower: softened(DECOR_RECIPES.shower),
  bedding: softened(DECOR_RECIPES.bedding),
  moulding: softened(DECOR_RECIPES.moulding),
} as const satisfies Record<string, Recipe>

export type RecipeId = keyof typeof RECIPES
