/**
 * The demo flat — a plan shaped for the 60-second story rather than for realism trivia.
 *
 * Hyde Park (template.ts) is a real developer plan and stays the reference case, but it
 * reads badly on camera: six rooms including an L-shaped bedroom wrapping a bathroom, a
 * corridor, and a living room chopped by a partition. In a viewport at speed that is visual
 * noise, and in a drawing set it costs a third of the sheet to L-shaped label placement.
 *
 * This plan is deliberately legible:
 *   - A living/dining room and a kitchen running the whole north elevation, with three
 *     windows into them. That is the hero space the walk-through and the render both use,
 *     and it is wide enough for a real seating group plus a dining set without crowding.
 *   - The kitchen is CLOSED, divided from the living room by w_living_kitchen. This is how
 *     a core-and-shell unit is actually handed over here, and knocking that wall through to
 *     get an open plan is the most common fit-out move in the market — so the demolition
 *     the demo performs is the one a real buyer would ask for, and the plan visibly
 *     transforms when it happens. Removing it leaves two zones and no divider, which is
 *     exactly the open-plan end state.
 *   - Two rectangular bedrooms, both with a south window, both big enough for a bed wall
 *     plus wardrobe — no room where the agent has to refuse a bed for want of 20 cm.
 *   - A compact bath and hall core in the middle, which keeps circulation legible in plan.
 *
 * 11.0 x 8.0 m, 88 m² gross — a realistic New Cairo two-bedroom. Every room is a rectangle,
 * so room labels, dimension strings and furniture glyphs all land cleanly.
 */
import type { Scene, Material } from './types'

const WALL_HEIGHT = 2.9
const plaster: Material = { name: 'white plaster', color: '#F2EDE8', texture: 'smooth plaster' }
const oakFloor: Material = { name: 'light oak planks', color: '#C8A882', texture: 'light oak wide-plank hardwood' }
const tile: Material = { name: 'porcelain tile', color: '#DCD8D2', texture: 'matte porcelain floor tile' }

export const DEMO_SCENE: Scene = {
  id: 'demo_flat',
  name: 'Unit 402, New Cairo',
  lighting: 'midday',
  walls: [
    // Envelope.
    { id: 'w_north', type: 'wall', start: [0, 8], end: [11, 8], height: WALL_HEIGHT, exterior: true, material: { ...plaster }, semantic: 'north_wall' },
    { id: 'w_south', type: 'wall', start: [0, 0], end: [11, 0], height: WALL_HEIGHT, exterior: true, material: { ...plaster }, semantic: 'south_wall' },
    { id: 'w_west', type: 'wall', start: [0, 0], end: [0, 8], height: WALL_HEIGHT, exterior: true, material: { ...plaster }, semantic: 'west_wall' },
    { id: 'w_east', type: 'wall', start: [11, 0], end: [11, 8], height: WALL_HEIGHT, exterior: true, material: { ...plaster }, semantic: 'east_wall' },
    // The line between the sleeping half and the living half.
    { id: 'w_master_living', type: 'wall', start: [0, 4.4], end: [4.4, 4.4], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'master_living_divider' },
    { id: 'w_hall_living', type: 'wall', start: [4.4, 4.4], end: [7, 4.4], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'hall_living_divider' },
    { id: 'w_bed2_kitchen', type: 'wall', start: [7, 4.4], end: [11, 4.4], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'bedroom2_kitchen_divider' },
    // The wall the demo takes out. 3.6 x 2.9 m = 10.4 m² of demolition.
    { id: 'w_living_kitchen', type: 'wall', start: [7.2, 4.4], end: [7.2, 8], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'living_kitchen_divider' },
    // Bath + hall core.
    { id: 'w_master_core', type: 'wall', start: [4.4, 0], end: [4.4, 4.4], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'master_core_divider' },
    { id: 'w_bed2_core', type: 'wall', start: [7, 0], end: [7, 4.4], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'bedroom2_core_divider' },
    { id: 'w_bath_hall', type: 'wall', start: [4.4, 2.2], end: [7, 2.2], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'bath_hall_divider' },
  ],
  zones: [
    // Living and Kitchen are separate zones AND separated by w_living_kitchen — the flat is
    // handed over closed. Taking that wall out is the demo's first move; the zones stay
    // distinct afterwards so the kitchen run still computes in an open-plan space.
    { id: 'zone_living', type: 'zone', name: 'Living / Dining', category: 'living', polygon: [[0, 4.4], [0, 8], [7.2, 8], [7.2, 4.4]], floorMaterial: { ...oakFloor } },
    { id: 'zone_kitchen', type: 'zone', name: 'Kitchen', category: 'kitchen', polygon: [[7.2, 4.4], [7.2, 8], [11, 8], [11, 4.4]], floorMaterial: { ...tile } },
    { id: 'zone_master', type: 'zone', name: 'Master Bedroom', category: 'bedroom', polygon: [[0, 0], [0, 4.4], [4.4, 4.4], [4.4, 0]], floorMaterial: { ...oakFloor } },
    { id: 'zone_bed2', type: 'zone', name: 'Bedroom 2', category: 'bedroom', polygon: [[7, 0], [7, 4.4], [11, 4.4], [11, 0]], floorMaterial: { ...oakFloor } },
    { id: 'zone_bath', type: 'zone', name: 'Bathroom', category: 'bathroom', polygon: [[4.4, 0], [4.4, 2.2], [7, 2.2], [7, 0]], floorMaterial: { ...tile } },
    { id: 'zone_hall', type: 'zone', name: 'Hall', category: 'hallway', polygon: [[4.4, 2.2], [4.4, 4.4], [7, 4.4], [7, 2.2]], floorMaterial: { ...tile } },
  ],
  openings: [
    // North elevation — the light source for the hero room.
    { id: 'win_lv_1', type: 'window', wallId: 'w_north', width: 1.8, height: 1.7, position: 0.17, sill: 0.75 },
    { id: 'win_lv_2', type: 'window', wallId: 'w_north', width: 1.8, height: 1.7, position: 0.44, sill: 0.75 },
    { id: 'win_kt_1', type: 'window', wallId: 'w_north', width: 1.6, height: 1.7, position: 0.82, sill: 0.75 },
    // West elevation — cross light into the living room.
    { id: 'win_lv_3', type: 'window', wallId: 'w_west', width: 1.5, height: 1.7, position: 0.78, sill: 0.75 },
    // Bedrooms.
    { id: 'win_mb_1', type: 'window', wallId: 'w_south', width: 1.6, height: 1.7, position: 0.2, sill: 0.75 },
    { id: 'win_b2_1', type: 'window', wallId: 'w_south', width: 1.6, height: 1.7, position: 0.82, sill: 0.75 },
    // Kitchen door, near the living-room end — redundant once the divider comes out.
    { id: 'door_living_kitchen', type: 'door', wallId: 'w_living_kitchen', width: 0.9, height: 2.1, position: 0.18 },
    // Doors, all off the hall.
    { id: 'door_hall_living', type: 'door', wallId: 'w_hall_living', width: 1.1, height: 2.1, position: 0.5 },
    { id: 'door_hall_master', type: 'door', wallId: 'w_master_core', width: 0.9, height: 2.1, position: 0.75 },
    { id: 'door_hall_bed2', type: 'door', wallId: 'w_bed2_core', width: 0.9, height: 2.1, position: 0.75 },
    { id: 'door_hall_bath', type: 'door', wallId: 'w_bath_hall', width: 0.8, height: 2.1, position: 0.5 },
  ],
  items: [],
  annotations: [],
}
