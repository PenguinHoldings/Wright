import type { WrightScene } from './wright-types'

export const DEFAULT_SCENE: WrightScene = {
  id: 'pascal-experiment',
  name: 'Wright × Pascal apartment',
  lighting: 'soft_diffuse',
  walls: [
    { id: 'wall_south', type: 'wall', start: [0, 0], end: [8, 0], height: 2.8, exterior: true, semantic: 'entry_wall', material: { name: 'warm white plaster', color: '#e9e4da' } },
    { id: 'wall_east', type: 'wall', start: [8, 0], end: [8, 6], height: 2.8, exterior: true, semantic: 'right_wall', material: { name: 'warm white plaster', color: '#e9e4da' } },
    { id: 'wall_north', type: 'wall', start: [8, 6], end: [0, 6], height: 2.8, exterior: true, semantic: 'window_wall', material: { name: 'warm white plaster', color: '#e9e4da' } },
    { id: 'wall_west', type: 'wall', start: [0, 6], end: [0, 0], height: 2.8, exterior: true, semantic: 'left_wall', material: { name: 'warm white plaster', color: '#e9e4da' } },
    { id: 'wall_divider', type: 'wall', start: [5.2, 0], end: [5.2, 3.5], height: 2.8, exterior: false, semantic: 'living_kitchen_divider', material: { name: 'warm white plaster', color: '#e9e4da' } },
  ],
  zones: [
    { id: 'zone_living', type: 'zone', name: 'Living room', category: 'living', polygon: [[0, 0], [5.2, 0], [5.2, 6], [0, 6]], floorMaterial: { name: 'natural oak', color: '#ae8963' } },
    { id: 'zone_kitchen', type: 'zone', name: 'Kitchen', category: 'kitchen', polygon: [[5.2, 0], [8, 0], [8, 6], [5.2, 6]], floorMaterial: { name: 'limestone tile', color: '#b8b0a0' } },
  ],
  openings: [
    { id: 'door_entry', type: 'door', wallId: 'wall_south', width: 0.95, height: 2.15, position: 0.16 },
    { id: 'window_north', type: 'window', wallId: 'wall_north', width: 2.4, height: 1.4, sill: 0.8, position: 0.38 },
    { id: 'window_kitchen', type: 'window', wallId: 'wall_east', width: 1.4, height: 1.2, sill: 0.95, position: 0.67 },
  ],
  items: [],
  annotations: [],
}
