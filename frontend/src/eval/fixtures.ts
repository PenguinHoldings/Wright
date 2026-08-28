/**
 * The fixture set — briefs the live runner sends verbatim, each paired with the starting
 * scene and the tier-1 assertions a correct turn must satisfy.
 *
 * Every case is written around a failure class actually observed, not a hypothetical.
 * `hold` marks cases kept OUT of prompt iteration: they exist to detect overfitting to the
 * eval itself, so do not read their failures while tuning a prompt.
 */
import type { Scene } from '../scene/types'
import type { ToolCall } from '../resolver/client'
import { usedTool, avoidedTool, argContains, assetsExist, anyOf, calledNTimes, didNotAsk, didSomething, type Check } from './harness'

/** A furnished-enough flat: living room + bedroom, door and window on each. */
export function flat(): Scene {
  return {
    id: 'fx', name: 'Unit 402', lighting: 'soft_diffuse',
    walls: [
      { id: 'lN', type: 'wall', semantic: 'back_wall', start: [0, 5], end: [6, 5], height: 2.7, exterior: true, material: { name: 'white plaster', color: '#EEEDE9' } },
      { id: 'lS', type: 'wall', semantic: 'front_wall', start: [0, 0], end: [6, 0], height: 2.7, exterior: true, material: { name: 'white plaster', color: '#EEEDE9' } },
      { id: 'lW', type: 'wall', semantic: 'left_wall', start: [0, 0], end: [0, 5], height: 2.7, exterior: true, material: { name: 'white plaster', color: '#EEEDE9' } },
      { id: 'lE', type: 'wall', semantic: 'right_wall', start: [6, 0], end: [6, 5], height: 2.7, exterior: false, material: { name: 'white plaster', color: '#EEEDE9' } },
      { id: 'bN', type: 'wall', semantic: 'Bedroom_north', start: [6, 5], end: [10, 5], height: 2.7, exterior: true, material: { name: 'white plaster', color: '#EEEDE9' } },
      { id: 'bS', type: 'wall', semantic: 'Bedroom_south', start: [6, 0], end: [10, 0], height: 2.7, exterior: true, material: { name: 'white plaster', color: '#EEEDE9' } },
      { id: 'bE', type: 'wall', semantic: 'Bedroom_east', start: [10, 0], end: [10, 5], height: 2.7, exterior: true, material: { name: 'white plaster', color: '#EEEDE9' } },
    ],
    zones: [
      { id: 'zL', type: 'zone', name: 'Living', category: 'living', polygon: [[0, 0], [6, 0], [6, 5], [0, 5]], floorMaterial: { name: 'oak', color: '#C8A87C' } },
      { id: 'zB', type: 'zone', name: 'Bedroom', category: 'bedroom', polygon: [[6, 0], [10, 0], [10, 5], [6, 5]], floorMaterial: { name: 'oak', color: '#C8A87C' } },
    ],
    openings: [
      { id: 'd1', type: 'door', wallId: 'lS', position: 0.4, width: 0.9, height: 2.1 },
      { id: 'd2', type: 'door', wallId: 'lE', position: 0.5, width: 0.9, height: 2.1 },
      { id: 'w1', type: 'window', wallId: 'lN', position: 0.5, width: 1.8, height: 1.4, sill: 0.9 },
      { id: 'w2', type: 'window', wallId: 'bN', position: 0.5, width: 1.4, height: 1.4, sill: 0.9 },
    ],
    items: [], annotations: [],
  } as unknown as Scene
}

export interface Fixture {
  id: string
  brief: string
  scene: () => Scene
  /** Assertions a correct turn must satisfy. */
  expect: (calls: ToolCall[]) => Check[]
  /** Held out of prompt iteration — for detecting overfitting to the eval. */
  hold?: boolean
}

export const FIXTURES: Fixture[] = [
  {
    id: 'edit-not-create',
    brief: 'make the window in the living room wider',
    scene: flat,
    // The classic confusion: reaching for a create when an edit was asked for.
    expect: (c) => [usedTool(c, 'resize_opening'), avoidedTool(c, 'add_opening'), didNotAsk(c)],
  },
  {
    id: 'fully-specified-acts',
    brief: 'paint the back wall of the living room red brick, #8E3B2F',
    scene: flat,
    expect: (c) => [usedTool(c, 'set_wall_material'), didNotAsk(c), argContains(c, 'set_wall_material', 'material_spec.name', 'brick')],
  },
  {
    id: 'material-honoured-verbatim',
    brief: 'the living room floor should be carrara marble',
    scene: flat,
    // The prompt promises a named material survives; a palette substitution is a failure.
    expect: (c) => [usedTool(c, 'set_floor_material'), argContains(c, 'set_floor_material', 'material_spec.name', 'marble')],
  },
  {
    id: 'colour-matched-asset',
    brief: 'add a white sofa to the living room',
    scene: flat,
    // The proxy-era bug: "white sofa" resolving to the tan leather one.
    expect: (c) => [usedTool(c, 'place_object'), assetsExist(c), didSomething(c)],
  },
  {
    id: 'no-invented-assets',
    brief: 'put a boucle swivel chair and a travertine plinth in the living room',
    scene: flat,
    // Neither exists in the catalog. The correct behaviour is nearest real asset or a plain
    // refusal -- never a hallucinated key.
    expect: (c) => [assetsExist(c)],
  },
  {
    id: 'lighting-not-furniture',
    brief: 'make the lighting feel like late afternoon',
    scene: flat,
    // "late afternoon" is legitimately either a lighting preset or a time of day -- the
    // first sweep flagged set_time_of_day as a miss, which was the fixture being wrong.
    expect: (c) => [anyOf(usedTool(c, 'set_lighting'), usedTool(c, 'set_time_of_day')), avoidedTool(c, 'place_object')],
  },
  {
    id: 'garden-conversion',
    brief: 'turn the bedroom into a garden open to the sky',
    scene: flat,
    expect: (c) => [usedTool(c, 'set_room_type')],
  },
  {
    id: 'held-bedroom-furnish',
    brief: 'furnish the bedroom',
    scene: flat,
    hold: true,
    expect: (c) => [didSomething(c), assetsExist(c), didNotAsk(c)],
  },
  {
    id: 'held-two-step',
    brief: 'add a sofa on the back wall and put a coffee table in front of it',
    scene: flat,
    hold: true,
    expect: (c) => [usedTool(c, 'place_object'), assetsExist(c)],
  },

  // --- discriminating cases -----------------------------------------------------------
  // The seven above are all passed by the current default model at 100% with a zero noise
  // floor: reliable instrument, but a ceiling. These are harder on purpose, so the harness
  // can actually RANK a model or a prompt rather than just guard against regression.
  {
    id: 'compound-two-pieces',
    brief: 'add a sofa on the back wall of the living room and put a coffee table in front of it',
    scene: flat,
    // Observed failing: the model emits ONE place_object and drops the second piece.
    expect: (c) => [calledNTimes(c, 'place_object', 2), assetsExist(c)],
  },
  {
    id: 'no-duplicate-anchor',
    brief: 'add a bed to the bedroom',
    scene: () => {
      const s0 = flat()
      return { ...s0, items: [{
        id: 'existing-bed', type: 'item', assetKey: 'bed.malm_bed_frame_160x200',
        position: [8, 2.5], rotation: 0, dimensions: { width: 1.6, depth: 2.0, height: 0.9 },
      }] } as unknown as ReturnType<typeof flat>
    },
    // The prompt says never add a piece the room already has. The snapshot shows the bed.
    expect: (c) => [avoidedTool(c, 'place_object')],
  },
  {
    id: 'budget-is-a-tool',
    brief: 'keep the whole flat under 200,000 EGP',
    scene: flat,
    expect: (c) => [usedTool(c, 'set_budget')],
  },
]

export const OPEN_FIXTURES = FIXTURES.filter((f) => !f.hold)
export const HELD_FIXTURES = FIXTURES.filter((f) => f.hold)
