/**
 * Archetype units — the two most common new-compound layouts in Cairo (docs/archive/REWORK.md §8.2).
 *
 * Rooms are axis-aligned rectangles (x east, y north, metres). Openings are points on wall
 * lines. Layout placements are hand-composed per room: every furniture slot a look defines
 * has a position, a heading (0 = the item's front faces north, 90 = east) and a footprint
 * envelope the chosen product must fit. Cameras are authored per room for renders and the
 * configurator's Room state.
 */
import type { Fixture, LayoutVariant, Opening, Plan, Room, SlotPlacement } from '../types'

const room = (id: string, name: string, type: Room['type'], x: number, y: number, w: number, h: number): Room =>
  ({ id, name, type, x, y, w, h })

const door = (id: string, x: number, y: number, width = 0.9): Opening =>
  ({ id, type: 'door', at: [x, y], width, height: 2.2, sill: 0 })

const win = (id: string, x: number, y: number, width: number, height = 1.6, sill = 0.7): Opening =>
  ({ id, type: 'window', at: [x, y], width, height, sill })

const put = (slot: SlotPlacement['slot'], x: number, y: number, rot: number, w: number, d: number, elevation = 0): SlotPlacement =>
  ({ slot, at: [x, y], rot, envelope: { w, d }, elevation })

const cam = (id: string, label: string, eye: [number, number, number], target: [number, number, number], fov = 60) =>
  ({ id, label, eye, target, fov })

const base = (x: number, y: number, rot: number, w: number): Fixture =>
  ({ kind: 'kitchen_base', at: [x, y], rot, w, d: 0.62, h: 0.9, elevation: 0 })

const upper = (x: number, y: number, rot: number, w: number): Fixture =>
  ({ kind: 'kitchen_upper', at: [x, y], rot, w, d: 0.35, h: 0.75, elevation: 1.5 })

const variant = (id: string, name: string, placements: SlotPlacement[], cameras: LayoutVariant['cameras'], fixtures: Fixture[] = []): LayoutVariant =>
  ({ id, name, placements, fixtures, cameras })

/** Eight dining chairs along both long sides of a table running north–south. */
function diningChairs(cx: number, y0: number, spacing = 0.6): SlotPlacement[] {
  const out: SlotPlacement[] = []
  for (let i = 0; i < 4; i++) {
    const y = y0 + i * spacing
    out.push(put('dining_chair', cx - 0.725, y, 90, 0.55, 0.6))
    out.push(put('dining_chair', cx + 0.725, y, 270, 0.55, 0.6))
  }
  return out
}

// ─── 3BR · ~165 m² ─────────────────────────────────────────────────────────

const threeBed: Plan = {
  id: 'compound-3br-165',
  name: '3-bedroom apartment',
  summary: '165 m² · reception with dining, family living, kitchen, master suite, two bedrooms, 3 baths',
  bedrooms: 3,
  wallHeight: 2.9,
  rooms: [
    room('reception', 'Reception', 'reception', 0, 0, 8, 6),
    room('entrance', 'Entrance', 'entrance', 8, 0, 2, 6),
    room('living', 'Family living', 'living', 10, 0, 5, 3),
    room('guest-wc', 'Guest WC', 'guest_wc', 10, 3, 1.5, 3),
    room('kitchen', 'Kitchen', 'kitchen', 11.5, 3, 3.5, 3),
    room('corridor', 'Corridor', 'corridor', 0, 6, 15, 1.2),
    room('bedroom-3', 'Bedroom 3', 'bedroom', 0, 7.2, 3.6, 3.8),
    room('bath', 'Bathroom', 'bath', 3.6, 7.2, 2, 3.8),
    room('master', 'Master bedroom', 'master', 5.6, 7.2, 4.4, 3.8),
    room('master-bath', 'Master bath', 'bath', 10, 7.2, 1.8, 3.8),
    room('bedroom-2', 'Bedroom 2', 'bedroom', 11.8, 7.2, 3.2, 3.8),
  ],
  openings: [
    door('entry', 9, 0, 1.0),
    door('reception-entrance', 8, 3, 1.6),
    door('entrance-corridor', 9, 6),
    door('entrance-living', 10, 1.5),
    door('entrance-wc', 10, 4.5, 0.8),
    door('kitchen-corridor', 13.25, 6),
    door('corridor-bedroom-3', 3.0, 7.2),
    door('corridor-bath', 4.6, 7.2, 0.8),
    door('corridor-master', 7.0, 7.2),
    door('master-bath', 10, 7.9, 0.8),
    door('corridor-bedroom-2', 12.6, 7.2),
    win('reception-s1', 2.2, 0, 2.4, 1.9, 0.5),
    win('reception-s2', 6.0, 0, 2.0, 1.9, 0.5),
    win('reception-w', 0, 3, 1.6),
    win('living-s', 12.5, 0, 2.4, 1.9, 0.5),
    win('kitchen-e', 15, 4.5, 1.4, 1.1, 1.1),
    win('bedroom-3-n', 1.8, 11, 1.6),
    win('bath-n', 4.6, 11, 0.6, 0.6, 1.6),
    win('master-n', 7.8, 11, 2.0),
    win('master-bath-n', 10.9, 11, 0.6, 0.6, 1.6),
    win('bedroom-2-n', 13.4, 11, 1.6),
  ],
  layouts: {
    reception: [
      variant('seating-west-dining-east', 'Seating by the window, dining by the entrance', [
        put('sofa', 2.2, 5.45, 180, 3.0, 1.1),
        put('wall_art', 2.2, 5.94, 180, 1.8, 0.1, 1.35),
        put('side_table', 4.05, 5.6, 180, 0.55, 0.55),
        put('lounge_chair', 1.3, 2.3, 0, 0.95, 0.95),
        put('lounge_chair', 3.1, 2.3, 0, 0.95, 0.95),
        put('coffee_table', 2.2, 3.85, 0, 1.3, 1.3),
        put('rug', 2.2, 3.85, 0, 3.4, 2.7),
        put('dining_table', 6.2, 3.0, 90, 2.6, 1.2),
        ...diningChairs(6.2, 2.1),
        put('sideboard', 6.2, 5.74, 180, 2.2, 0.5),
        put('pendant', 6.2, 3.0, 0, 1.0, 1.0),
      ], [
        cam('seating', 'Seating', [0.5, 0.45, 1.55], [4.6, 4.3, 0.75], 66),
        cam('dining', 'Dining', [1.2, 0.8, 1.6], [6.2, 3.4, 0.9]),
      ]),
    ],
    entrance: [
      variant('console', 'Console by the reception', [
        put('console', 8.2, 5.0, 90, 1.35, 0.42),
      ], [cam('entrance', 'Entrance', [9.6, 0.5, 1.6], [8.6, 4.6, 1.0], 65)]),
    ],
    living: [
      variant('sofa-north', 'Sofa facing the window', [
        put('sofa', 12.8, 2.47, 180, 2.9, 1.05),
        put('media_unit', 12.8, 0.23, 0, 2.4, 0.46),
        put('coffee_table', 12.8, 1.4, 0, 1.2, 0.72),
        put('armchair', 14.45, 1.25, 270, 0.9, 0.92),
        put('rug', 12.8, 1.5, 0, 2.9, 2.0),
        put('floor_lamp', 10.35, 2.6, 0, 0.5, 0.5),
      ], [cam('living', 'Family living', [10.4, 0.35, 1.5], [13.4, 2.2, 0.8], 65)]),
    ],
    'guest-wc': [
      variant('vanity-north', 'Vanity opposite the door', [
        put('vanity', 10.75, 5.75, 180, 0.8, 0.5),
        put('bath_mirror', 10.75, 5.98, 180, 0.7, 0.05, 1.15),
      ], [cam('wc', 'Guest WC', [10.3, 3.3, 1.5], [10.75, 5.6, 1.2], 70)]),
    ],
    kitchen: [
      variant('l-shape', 'L-shaped kitchen', [], [cam('kitchen', 'Kitchen', [11.85, 5.7, 1.6], [14.4, 3.6, 0.9], 70)], [
        base(14.69, 4.5, 270, 3.0),
        base(12.94, 3.31, 0, 2.88),
        upper(12.94, 3.175, 0, 2.88),
      ]),
    ],
    'bedroom-3': [
      variant('bed-west', 'Bed against the west wall', [
        put('bed', 1.1, 9.5, 90, 1.75, 2.15),
        put('wardrobe', 1.3, 7.51, 0, 2.1, 0.62),
        put('desk', 3.3, 9.9, 270, 1.2, 0.62),
        put('rug', 1.9, 9.5, 90, 1.8, 2.0),
      ], [cam('bedroom-3', 'Bedroom 3', [3.3, 7.55, 1.5], [1.1, 9.9, 0.6], 70)]),
    ],
    bath: [
      variant('vanity-west', 'Vanity on the west wall', [
        put('vanity', 3.85, 9.0, 90, 1.05, 0.52),
        put('bath_mirror', 3.61, 9.0, 90, 0.9, 0.05, 1.15),
      ], [cam('bath', 'Bathroom', [5.3, 7.5, 1.55], [3.9, 9.6, 1.1], 70)]),
    ],
    master: [
      variant('bed-west', 'Bed facing the dresser', [
        put('bed', 6.73, 9.45, 90, 1.95, 2.25),
        put('nightstand', 5.85, 8.15, 90, 0.55, 0.45),
        put('nightstand', 5.85, 10.7, 90, 0.55, 0.45),
        put('wardrobe', 9.69, 9.6, 270, 2.4, 0.62),
        put('dresser', 8.5, 7.46, 0, 1.4, 0.52),
        put('rug', 7.35, 9.45, 90, 2.4, 2.0),
        put('pendant', 7.6, 9.4, 0, 0.9, 0.9),
      ], [cam('master', 'Master bedroom', [9.55, 7.55, 1.55], [6.3, 9.7, 0.7], 70)]),
    ],
    'master-bath': [
      variant('vanity-east', 'Vanity on the east wall', [
        put('vanity', 11.55, 9.2, 270, 1.05, 0.52),
        put('bath_mirror', 11.79, 9.2, 270, 0.9, 0.05, 1.15),
      ], [cam('master-bath', 'Master bath', [10.25, 7.5, 1.55], [11.6, 9.8, 1.1], 70)]),
    ],
    'bedroom-2': [
      variant('bed-east', 'Bed against the east wall', [
        put('bed', 13.9, 9.5, 270, 1.75, 2.15),
        put('wardrobe', 14.1, 7.51, 0, 1.75, 0.62),
        put('desk', 12.1, 9.8, 90, 1.15, 0.62),
        put('rug', 13.3, 9.5, 90, 1.8, 1.8),
      ], [cam('bedroom-2', 'Bedroom 2', [12.15, 7.55, 1.5], [14.2, 9.9, 0.6], 70)]),
    ],
    corridor: [
      variant('empty', 'Corridor', [], [cam('corridor', 'Corridor', [14.6, 6.6, 1.6], [0.5, 6.6, 1.2], 60)]),
    ],
  },
}

// ─── 2BR · ~126 m² ─────────────────────────────────────────────────────────

const twoBed: Plan = {
  id: 'compound-2br-126',
  name: '2-bedroom apartment',
  summary: '126 m² · reception with dining, kitchen, master suite, bedroom, 2 baths + guest WC',
  bedrooms: 2,
  wallHeight: 2.9,
  rooms: [
    room('reception', 'Reception', 'reception', 0, 0, 7, 5.5),
    room('entrance', 'Entrance', 'entrance', 7, 0, 2, 5.5),
    room('guest-wc', 'Guest WC', 'guest_wc', 9, 0, 1.5, 2),
    room('utility', 'Utility', 'utility', 10.5, 0, 1.5, 2),
    room('kitchen', 'Kitchen', 'kitchen', 9, 2, 3, 3.5),
    room('corridor', 'Corridor', 'corridor', 0, 5.5, 12, 1.2),
    room('bedroom-2', 'Bedroom 2', 'bedroom', 0, 6.7, 3.6, 3.8),
    room('bath', 'Bathroom', 'bath', 3.6, 6.7, 2, 3.8),
    room('master', 'Master bedroom', 'master', 5.6, 6.7, 4.6, 3.8),
    room('master-bath', 'Master bath', 'bath', 10.2, 6.7, 1.8, 3.8),
  ],
  openings: [
    door('entry', 8, 0, 1.0),
    door('reception-entrance', 7, 2.75, 1.6),
    door('entrance-corridor', 8, 5.5),
    door('entrance-kitchen', 9, 3.5),
    door('entrance-wc', 9, 1.0, 0.8),
    door('kitchen-utility', 11.25, 2, 0.8),
    door('corridor-bedroom-2', 3.0, 6.7),
    door('corridor-bath', 4.6, 6.7, 0.8),
    door('corridor-master', 7.0, 6.7),
    door('master-bath', 10.2, 7.4, 0.8),
    win('reception-s1', 2.0, 0, 2.4, 1.9, 0.5),
    win('reception-s2', 5.2, 0, 1.8, 1.9, 0.5),
    win('reception-w', 0, 2.75, 1.6),
    win('kitchen-e', 12, 3.75, 1.4, 1.1, 1.1),
    win('wc-s', 9.75, 0, 0.5, 0.5, 1.7),
    win('utility-s', 11.25, 0, 0.6, 0.6, 1.5),
    win('bedroom-2-n', 1.8, 10.5, 1.6),
    win('bath-n', 4.6, 10.5, 0.6, 0.6, 1.6),
    win('master-n', 7.9, 10.5, 2.0),
    win('master-bath-n', 11.1, 10.5, 0.6, 0.6, 1.6),
  ],
  layouts: {
    reception: [
      variant('seating-west-dining-east', 'Seating by the window, dining by the entrance', [
        put('sofa', 1.9, 4.95, 180, 2.9, 1.1),
        put('wall_art', 1.9, 5.44, 180, 1.8, 0.1, 1.35),
        put('side_table', 3.65, 5.15, 180, 0.55, 0.55),
        put('lounge_chair', 1.0, 2.0, 0, 0.95, 0.95),
        put('lounge_chair', 2.8, 2.0, 0, 0.95, 0.95),
        put('coffee_table', 1.9, 3.45, 0, 1.3, 1.3),
        put('rug', 1.9, 3.45, 0, 3.2, 2.5),
        put('dining_table', 5.4, 2.75, 90, 2.6, 1.2),
        ...diningChairs(5.4, 1.85),
        put('sideboard', 5.4, 5.24, 180, 2.2, 0.5),
        put('pendant', 5.4, 2.75, 0, 1.0, 1.0),
      ], [
        cam('seating', 'Seating', [0.45, 0.4, 1.55], [4.1, 3.9, 0.75], 66),
        cam('dining', 'Dining', [0.8, 0.7, 1.6], [5.4, 3.1, 0.9]),
      ]),
    ],
    entrance: [
      variant('console', 'Console by the reception', [
        put('console', 7.2, 4.5, 90, 1.35, 0.42),
      ], [cam('entrance', 'Entrance', [8.6, 0.5, 1.6], [7.6, 4.2, 1.0], 65)]),
    ],
    'guest-wc': [
      variant('vanity-east', 'Vanity opposite the door', [
        put('vanity', 10.25, 1.2, 270, 0.8, 0.5),
        put('bath_mirror', 10.49, 1.2, 270, 0.7, 0.05, 1.15),
      ], [cam('wc', 'Guest WC', [9.15, 0.2, 1.5], [10.3, 1.4, 1.2], 75)]),
    ],
    utility: [
      variant('empty', 'Utility', [], [cam('utility', 'Utility', [10.6, 1.9, 1.6], [11.6, 0.4, 1.0], 75)]),
    ],
    kitchen: [
      variant('l-shape', 'L-shaped kitchen', [], [cam('kitchen', 'Kitchen', [9.3, 2.3, 1.6], [11.4, 4.9, 0.9], 70)], [
        base(10.5, 5.19, 180, 3.0),
        base(11.69, 3.89, 270, 1.98),
        upper(10.5, 5.325, 180, 3.0),
      ]),
    ],
    corridor: [
      variant('empty', 'Corridor', [], [cam('corridor', 'Corridor', [11.6, 6.1, 1.6], [0.5, 6.1, 1.2], 60)]),
    ],
    'bedroom-2': [
      variant('bed-west', 'Bed against the west wall', [
        put('bed', 1.1, 9.0, 90, 1.75, 2.15),
        put('wardrobe', 1.3, 7.01, 0, 2.1, 0.62),
        put('desk', 3.3, 9.4, 270, 1.2, 0.62),
        put('rug', 1.9, 9.0, 90, 1.8, 2.0),
      ], [cam('bedroom-2', 'Bedroom 2', [3.3, 7.05, 1.5], [1.1, 9.4, 0.6], 70)]),
    ],
    bath: [
      variant('vanity-west', 'Vanity on the west wall', [
        put('vanity', 3.85, 8.5, 90, 1.05, 0.52),
        put('bath_mirror', 3.61, 8.5, 90, 0.9, 0.05, 1.15),
      ], [cam('bath', 'Bathroom', [5.3, 7.0, 1.55], [3.9, 9.1, 1.1], 70)]),
    ],
    master: [
      variant('bed-west', 'Bed facing the dresser', [
        put('bed', 6.73, 8.95, 90, 1.95, 2.25),
        put('nightstand', 5.85, 7.65, 90, 0.55, 0.45),
        put('nightstand', 5.85, 10.2, 90, 0.55, 0.45),
        put('wardrobe', 9.89, 9.2, 270, 2.4, 0.62),
        put('dresser', 8.7, 6.96, 0, 1.4, 0.52),
        put('rug', 7.4, 8.95, 90, 2.4, 2.0),
        put('pendant', 7.8, 8.9, 0, 0.9, 0.9),
      ], [cam('master', 'Master bedroom', [9.75, 7.05, 1.55], [6.3, 9.2, 0.7], 70)]),
    ],
    'master-bath': [
      variant('vanity-east', 'Vanity on the east wall', [
        put('vanity', 11.75, 8.8, 270, 1.05, 0.52),
        put('bath_mirror', 11.99, 8.8, 270, 0.9, 0.05, 1.15),
      ], [cam('master-bath', 'Master bath', [10.45, 7.0, 1.55], [11.8, 9.4, 1.1], 70)]),
    ],
  },
}

export const PLANS_SRC: Plan[] = [threeBed, twoBed]
