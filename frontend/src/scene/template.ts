/**
 * The seed scene — a 12×9m two-bedroom flat ("Hyde Park Flat").
 *
 * A designer opens a project onto this template (main.tex §2.4: "opens a project and
 * loads a Style Profile, then begins to talk"). Floor-plan import that produces a fresh
 * Scene is a future path; v1 starts here.
 */
import type { Scene, Material } from './types'

const WALL_HEIGHT = 2.7
const plaster: Material = { name: 'white plaster', color: '#F2EDE8', texture: 'smooth plaster' }
const oakFloor: Material = { name: 'light oak planks', color: '#C8A882', texture: 'light oak wide-plank hardwood' }

export const TEMPLATE_SCENE: Scene = {
  id: 'hyde_park_flat',
  name: 'Hyde Park Flat',
  // midday, not soft_diffuse: the demo default must throw real sun shadows through the
  // windows — lightbox lighting is what made the viewport read as a miniature.
  lighting: 'midday',
  walls: [
    { id: 'wall_top_lv', type: 'wall', start: [0, 9], end: [8, 9], height: WALL_HEIGHT, exterior: true, material: { ...plaster }, semantic: 'back_wall' },
    { id: 'wall_top_kt', type: 'wall', start: [8, 9], end: [12, 9], height: WALL_HEIGHT, exterior: true, material: { ...plaster }, semantic: 'kitchen_back_wall' },
    { id: 'wall_left', type: 'wall', start: [0, 0], end: [0, 9], height: WALL_HEIGHT, exterior: true, material: { ...plaster }, semantic: 'left_wall' },
    { id: 'wall_right', type: 'wall', start: [12, 0], end: [12, 9], height: WALL_HEIGHT, exterior: true, material: { ...plaster }, semantic: 'right_wall' },
    { id: 'wall_bot_mb', type: 'wall', start: [0, 0], end: [6, 0], height: WALL_HEIGHT, exterior: true, material: { ...plaster }, semantic: 'master_south_wall' },
    { id: 'wall_bot_hw', type: 'wall', start: [6, 0], end: [8, 0], height: WALL_HEIGHT, exterior: true, material: { ...plaster }, semantic: 'hallway_south_wall' },
    { id: 'wall_bot_b2', type: 'wall', start: [8, 0], end: [12, 0], height: WALL_HEIGHT, exterior: true, material: { ...plaster }, semantic: 'bedroom2_south_wall' },
    { id: 'wall_lv_kt', type: 'wall', start: [8, 4], end: [8, 9], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'living_kitchen_divider' },
    { id: 'wall_mid_lm', type: 'wall', start: [0, 4], end: [6, 4], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'living_master_divider' },
    { id: 'wall_mid_lh', type: 'wall', start: [6, 4], end: [8, 4], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'living_hallway_divider' },
    { id: 'wall_mid_kb', type: 'wall', start: [8, 4], end: [12, 4], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'kitchen_bath_divider' },
    { id: 'wall_mb_hw', type: 'wall', start: [6, 0], end: [6, 4], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'master_hallway_divider' },
    { id: 'wall_hw_rb', type: 'wall', start: [8, 0], end: [8, 4], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'hallway_right_block_divider' },
    // Bathroom is the 2×2 corner at [8,2]–[10,4]; Bedroom 2 wraps it as a 12 m² L. (The old
    // 4×2 strip split made a corridor-shaped "bedroom" no standard bed could fit — a demo prop
    // that forced the agent to fail in public.)
    { id: 'wall_bt_b2', type: 'wall', start: [8, 2], end: [10, 2], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'bath_bedroom2_divider' },
    { id: 'wall_bt_b2_e', type: 'wall', start: [10, 2], end: [10, 4], height: WALL_HEIGHT, exterior: false, material: { ...plaster }, semantic: 'bath_east_wall' },
  ],
  zones: [
    { id: 'zone_living', type: 'zone', name: 'Living Room', category: 'living', polygon: [[0, 4], [0, 9], [8, 9], [8, 4]], floorMaterial: { ...oakFloor } },
    { id: 'zone_kitchen', type: 'zone', name: 'Kitchen', category: 'kitchen', polygon: [[8, 4], [8, 9], [12, 9], [12, 4]], floorMaterial: { ...oakFloor } },
    { id: 'zone_master', type: 'zone', name: 'Master Bedroom', category: 'bedroom', polygon: [[0, 0], [0, 4], [6, 4], [6, 0]], floorMaterial: { ...oakFloor } },
    { id: 'zone_hallway', type: 'zone', name: 'Hallway', category: 'hallway', polygon: [[6, 0], [6, 4], [8, 4], [8, 0]], floorMaterial: { ...oakFloor } },
    { id: 'zone_bath', type: 'zone', name: 'Bathroom', category: 'bathroom', polygon: [[8, 2], [8, 4], [10, 4], [10, 2]], floorMaterial: { ...oakFloor } },
    { id: 'zone_bed2', type: 'zone', name: 'Bedroom 2', category: 'bedroom', polygon: [[8, 0], [8, 2], [10, 2], [10, 4], [12, 4], [12, 0]], floorMaterial: { ...oakFloor } },
  ],
  openings: [
    { id: 'win_lv1', type: 'window', wallId: 'wall_top_lv', width: 1.5, height: 1.5, position: 0.25, sill: 0.8 },
    { id: 'win_lv2', type: 'window', wallId: 'wall_top_lv', width: 1.5, height: 1.5, position: 0.625, sill: 0.8 },
    { id: 'win_kt1', type: 'window', wallId: 'wall_top_kt', width: 1.5, height: 1.5, position: 0.5, sill: 0.8 },
    { id: 'win_mb1', type: 'window', wallId: 'wall_bot_mb', width: 1.5, height: 1.5, position: 0.5, sill: 0.8 },
    { id: 'win_b21', type: 'window', wallId: 'wall_bot_b2', width: 1.2, height: 1.2, position: 0.5, sill: 0.8 },
    { id: 'door_lv_kt', type: 'door', wallId: 'wall_lv_kt', width: 0.9, height: 2.1, position: 0.5 },
    { id: 'door_lv_hw', type: 'door', wallId: 'wall_mid_lh', width: 0.9, height: 2.1, position: 0.5 },
    { id: 'door_mb_hw', type: 'door', wallId: 'wall_mb_hw', width: 0.9, height: 2.1, position: 0.5 },
    { id: 'door_hw_bt', type: 'door', wallId: 'wall_hw_rb', width: 0.8, height: 2.1, position: 0.75 },
    { id: 'door_hw_b2', type: 'door', wallId: 'wall_hw_rb', width: 0.9, height: 2.1, position: 0.25 },
  ],
  items: [],
}
