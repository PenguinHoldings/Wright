/**
 * Real compounds and their unit types (docs/goal-unit-page.md §2), redrawn by hand from the floor
 * plans published with listings on Nawy and from developer sheets. Our own drawings: rectangles for
 * rooms, doors and windows on their walls. The source images are not kept or shown, only linked.
 *
 * Rooms are written as they read on the drawing, in metres with y running DOWN the page from the top
 * edge; `unit()` flips them to plan coordinates (y north). Where the source prints a room's size,
 * that size is used and recorded in `printed` (a test holds every drawn room to it within 10 cm);
 * otherwise the drawing is scaled from its own proportions and the published area, and the unit says
 * so (`scaled`). Doors and windows start from `suggestOpenings` (the way Egyptian units are laid
 * out); `drop` removes a suggestion that is wrong for this drawing and `add` places what it shows.
 *
 * Collected 2026-10-21 by reading the pages in a browser at a person's pace (owner's decision,
 * docs/goal-unit-page.md §2). Nawy is credited as the source on every unit drawn from it.
 */
import type { RoomType } from '../types'

export const RETRIEVED = '2026-10-21'

export type AreaId = 'new-cairo' | 'east-cairo' | 'october' | 'sheikh-zayed'

export const AREAS: Record<AreaId, { en: string; ar: string }> = {
  'new-cairo': { en: 'New Cairo', ar: 'القاهرة الجديدة' },
  'east-cairo': { en: 'East Cairo', ar: 'شرق القاهرة' },
  october: { en: '6th of October', ar: 'السادس من أكتوبر' },
  'sheikh-zayed': { en: 'Sheikh Zayed', ar: 'الشيخ زايد' },
}

/** [id, name, type, x0, y0, x1, y1] in metres, y down the drawing. */
export type RoomRow = [string, string, RoomType, number, number, number, number]
/** A door or window as drawn: centre on a wall line (metres, y down). */
export type OpeningRow = { id: string; type: 'door' | 'window'; at: [number, number]; width: number; height?: number; sill?: number }

export interface UnitSource {
  id: string
  /** The developer's own code when the sheet prints one ("05-3BR", "Type B"). */
  code: string | null
  name: { en: string; ar: string }
  bedrooms: number
  baths: number
  /** Built-up area as published (m²): includes walls and a share of common areas. */
  bua: number
  delivery: string
  /** The listing the plan was read from, and who published it. */
  source: { url: string; publisher: string; retrieved: string }
  /** Printed room sizes (metres, either way round), when the source prints them. */
  printed?: Record<string, [number, number]>
  rooms: RoomRow[]
  drop?: string[]
  add?: OpeningRow[]
}

export interface CompoundSource {
  id: string
  name: { en: string; ar: string }
  developer: { en: string; ar: string }
  area: AreaId
  district: { en: string; ar: string }
  /** Number of units, when the developer publishes it. */
  units: number | null
  finishing: 'core_shell'
  handover: string
  sources: { label: string; url: string }[]
  unitTypes: UnitSource[]
}

const nawy = (path: string) => ({ url: `https://www.nawy.com${path}`, publisher: 'Nawy', retrieved: RETRIEVED })
const door = (id: string, at: [number, number], width = 0.8): OpeningRow => ({ id, type: 'door', at, width })
const entry = (at: [number, number]): OpeningRow => ({ id: 'entry', type: 'door', at, width: 1.0, height: 2.2 })

export const COMPOUND_SOURCES: CompoundSource[] = [
  {
    id: 'mv-icity-new-cairo',
    name: { en: 'Mountain View iCity New Cairo', ar: 'ماونتن ڤيو آي سيتي القاهرة الجديدة' },
    developer: { en: 'Mountain View', ar: 'ماونتن ڤيو' },
    area: 'new-cairo',
    district: { en: 'Fifth Settlement', ar: 'التجمع الخامس' },
    units: 8750,
    finishing: 'core_shell',
    handover: 'Phases delivered 2023–2026',
    sources: [
      { label: 'Mountain View (developer)', url: 'https://www.mountainviewegypt.com/projects/icity-new-cairo' },
      { label: 'Nawy', url: 'https://www.nawy.com/compound/195-mountain-view-icity-new-cairo' },
    ],
    unitTypes: [
      {
        id: '3br-155', code: null, name: { en: '3-bedroom, 155 m²', ar: '3 غرف نوم، 155 م²' }, bedrooms: 3, baths: 3, bua: 155, delivery: 'Ready to move',
        source: nawy('/compound/195-mountain-view-icity-new-cairo/property/127550'),
        printed: { 'bedroom-1': [3.98, 3.63], 'bedroom-2': [3.98, 3.63], master: [3.6, 4.47], 'master-bath': [2.18, 1.58], dressing: [2.18, 1.6], kitchen: [3.04, 1.83], reception: [4.75, 5.15], 'guest-wc': [2.18, 1.35], bath: [2.0, 1.83] },
        rooms: [
          ['reception', 'Reception', 'reception', 0, 0, 4.75, 5.15],
          ['bedroom-2', 'Bedroom 2', 'bedroom', 4.75, 0, 8.38, 3.98],
          ['bedroom-1', 'Bedroom 1', 'bedroom', 8.38, 0, 12.01, 3.98],
          ['corridor', 'Corridor', 'corridor', 4.75, 3.98, 9.92, 5.15],
          ['master', 'Master bedroom', 'master', 9.92, 3.98, 13.52, 8.45],
          ['entrance', 'Entrance', 'entrance', 0, 5.15, 2.7, 6.98],
          ['kitchen', 'Kitchen', 'kitchen', 2.7, 5.15, 5.74, 6.98],
          ['bath', 'Bathroom', 'bath', 5.74, 5.15, 7.74, 6.98],
          ['dressing', 'Dressing', 'utility', 7.74, 5.15, 9.92, 6.75],
          ['master-bath', 'Master bathroom', 'bath', 7.74, 6.75, 9.92, 8.33],
          ['guest-wc', 'Guest toilet', 'guest_wc', 1.1, 6.98, 3.28, 8.33],
        ],
        add: [door('entrance-kitchen', [2.7, 6.06], 0.9)],
      },
      {
        id: '2br-140', code: null, name: { en: '2-bedroom, 140 m²', ar: 'غرفتين نوم، 140 م²' }, bedrooms: 2, baths: 2, bua: 140, delivery: 'Ready to move',
        source: nawy('/compound/195-mountain-view-icity-new-cairo/property/135726'),
        rooms: [
          ['bedroom-1', 'Bedroom 1', 'bedroom', 0, 2.14, 4.29, 6.67],
          ['bath', 'Bathroom', 'bath', 4.29, 2.14, 6.86, 5.33],
          ['bedroom-2', 'Bedroom 2', 'master', 6.86, 0, 11.05, 5.33],
          ['reception', 'Reception', 'reception', 11.05, 0, 17.33, 6.67],
          ['corridor', 'Corridor', 'corridor', 4.29, 5.33, 11.05, 6.67],
          ['kitchen', 'Kitchen', 'kitchen', 6.19, 6.67, 9.71, 9.52],
          ['guest-wc', 'Toilet', 'guest_wc', 9.71, 6.67, 11.14, 9.52],
        ],
        drop: ['entry'],
        add: [entry([16.3, 6.67])],
      },
      {
        id: '3br-140', code: null, name: { en: '3-bedroom, 140 m²', ar: '3 غرف نوم، 140 م²' }, bedrooms: 3, baths: 3, bua: 140, delivery: 'Ready to move',
        source: nawy('/compound/195-mountain-view-icity-new-cairo/property/133521'),
        printed: { reception: [4.25, 6.3], entrance: [1.95, 2.5], 'guest-wc': [1.3, 2.55], kitchen: [3.3, 2.55], corridor: [5.5, 1.2], bath: [1.9, 2.55], 'bedroom-1': [3.7, 3.85], 'bedroom-2': [3.65, 4.45], master: [3.95, 4.0], 'master-bath': [3.5, 1.85], dressing: [1.3, 2.55] },
        rooms: [
          ['master-bath', 'Master bathroom', 'bath', 0.45, 0, 3.95, 1.85],
          ['master', 'Master bedroom', 'master', 0, 1.85, 3.95, 5.85],
          ['dressing', 'Master dressing', 'utility', 3.95, 2.1, 5.25, 4.65],
          ['bath', 'Bathroom', 'bath', 5.25, 2.1, 7.15, 4.65],
          ['guest-wc', 'Guest toilet', 'guest_wc', 7.15, 2.1, 8.45, 4.65],
          ['kitchen', 'Kitchen', 'kitchen', 8.45, 2.1, 11.75, 4.65],
          ['entrance', 'Entrance', 'entrance', 11.75, 2.15, 13.7, 4.65],
          ['corridor', 'Corridor', 'corridor', 3.95, 4.65, 9.45, 5.85],
          ['bedroom-2', 'Bedroom 02', 'bedroom', 2.1, 5.85, 5.75, 10.3],
          ['bedroom-1', 'Bedroom 01', 'bedroom', 5.75, 5.85, 9.45, 9.7],
          ['reception', 'Reception', 'reception', 9.45, 4.65, 13.7, 10.95],
        ],
        add: [door('entrance-kitchen', [11.75, 3.4], 0.9)],
      },
      {
        id: '3br-170', code: null, name: { en: '3-bedroom, 170 m²', ar: '3 غرف نوم، 170 م²' }, bedrooms: 3, baths: 3, bua: 170, delivery: 'Ready to move',
        source: nawy('/compound/195-mountain-view-icity-new-cairo/property/131566'),
        rooms: [
          ['bedroom-1', 'Bedroom 1', 'bedroom', 0, 1.35, 4.01, 4.29],
          ['bath', 'Bathroom', 'bath', 4.01, 1.35, 6.38, 4.29],
          ['bedroom-2', 'Bedroom 2', 'bedroom', 6.38, 0, 10.47, 4.29],
          ['reception', 'Reception', 'reception', 10.47, 0, 16.48, 7.08],
          ['corridor', 'Corridor', 'corridor', 0, 4.29, 10.47, 5.44],
          ['master', 'Master bedroom', 'master', 0, 5.44, 5.56, 9.53],
          ['kitchen', 'Kitchen', 'kitchen', 5.56, 5.44, 8.91, 8.3],
          ['guest-wc', 'Toilet', 'guest_wc', 8.91, 5.44, 10.47, 8.47],
          ['master-bath', 'Master bathroom', 'bath', 5.56, 8.3, 7.69, 9.53],
        ],
        drop: ['entry'],
        add: [entry([11.2, 7.08])],
      },
      {
        id: '2br-120', code: null, name: { en: '2-bedroom, 120 m²', ar: 'غرفتين نوم، 120 م²' }, bedrooms: 2, baths: 2, bua: 120, delivery: 'Ready to move',
        source: nawy('/compound/195-mountain-view-icity-new-cairo/property/115874'),
        rooms: [
          ['master-bath', 'Master bathroom', 'bath', 0.22, 0, 3.6, 1.99],
          ['dressing', 'Master dressing', 'utility', 0.22, 1.99, 3.6, 3.98],
          ['master', 'Master bedroom', 'master', 0, 3.98, 3.6, 8.6],
          ['bath', 'Bathroom', 'bath', 3.6, 1.51, 6.18, 3.87],
          ['kitchen', 'Kitchen', 'kitchen', 6.18, 1.51, 10.48, 3.87],
          ['corridor', 'Corridor', 'corridor', 3.6, 3.87, 7.63, 5.11],
          ['bedroom-2', 'Bedroom 2', 'bedroom', 3.6, 5.11, 7.63, 9.14],
          ['reception', 'Reception', 'reception', 7.63, 3.87, 11.77, 10.59],
        ],
        drop: ['entry'],
        add: [entry([11.1, 3.87]), door('master-bath-dressing', [1.9, 1.99]), door('dressing-master', [1.9, 3.98])],
      },
    ],
  },
  {
    id: 'mv-park-icity-october',
    name: { en: 'MV Park, iCity October', ar: 'إم ڤي بارك، آي سيتي أكتوبر' },
    developer: { en: 'Mountain View', ar: 'ماونتن ڤيو' },
    area: 'october',
    district: { en: 'New October', ar: 'أكتوبر الجديدة' },
    units: null,
    finishing: 'core_shell',
    handover: '2027',
    sources: [
      { label: 'Mountain View (developer)', url: 'https://www.mountainviewegypt.com/projects/icity-october' },
      { label: 'Nawy', url: 'https://www.nawy.com/compound/1889-mv-park-icity-new-october' },
    ],
    unitTypes: [
      {
        id: '3br-140', code: null, name: { en: '3-bedroom, 140 m²', ar: '3 غرف نوم، 140 م²' }, bedrooms: 3, baths: 3, bua: 140, delivery: '2027',
        source: nawy('/compound/1889-mv-park-icity-new-october/property/133926'),
        rooms: [
          ['master-bath', 'Master bathroom', 'bath', 0.65, 0, 3.98, 1.63],
          ['master', 'Master bedroom', 'master', 0, 1.63, 3.98, 5.2],
          ['dressing', 'Dressing', 'utility', 3.98, 1.34, 5.49, 3.86],
          ['bath', 'Bathroom', 'bath', 5.49, 1.34, 7.44, 3.86],
          ['guest-wc', 'Guest toilet', 'guest_wc', 7.44, 1.34, 8.86, 3.86],
          ['kitchen', 'Kitchen', 'kitchen', 8.86, 1.34, 12.32, 3.86],
          ['entrance', 'Entrance', 'entrance', 12.32, 1.34, 14.27, 3.86],
          ['corridor', 'Lobby', 'corridor', 3.98, 3.86, 10.0, 5.2],
          ['bedroom-2', 'Bedroom 02', 'bedroom', 1.95, 5.2, 6.02, 9.76],
          ['bedroom-1', 'Bedroom 01', 'bedroom', 6.02, 5.2, 10.0, 9.15],
          ['reception', 'Reception', 'reception', 10.0, 3.86, 14.27, 10.45],
        ],
      },
    ],
  },
  {
    id: 'botanica',
    name: { en: 'Botanica', ar: 'بوتانيكا' },
    developer: { en: 'Palm Hills Developments', ar: 'بالم هيلز' },
    area: 'october',
    district: { en: '6th of October', ar: 'السادس من أكتوبر' },
    units: null,
    finishing: 'core_shell',
    handover: '2026',
    sources: [{ label: 'Nawy', url: 'https://www.nawy.com/compound/67-botanica' }],
    unitTypes: [
      {
        id: '05-3br', code: '05-3BR', name: { en: '3-bedroom, 140 m² (05-3BR)', ar: '3 غرف نوم، 140 م² (05-3BR)' }, bedrooms: 3, baths: 3, bua: 140, delivery: '2026',
        source: nawy('/compound/67-botanica/property/123576'),
        printed: { reception: [3.8, 8.05], kitchen: [3.0, 3.45], bath: [2.0, 2.15], 'master-bath': [1.5, 2.6], dressing: [1.6, 2.6], master: [3.3, 3.3], 'bedroom-1': [3.3, 3.3], 'bedroom-2': [3.3, 3.3] },
        rooms: [
          ['entrance', 'Entrance', 'entrance', 0, 0, 1.9, 1.5],
          ['guest-wc', 'Guest toilet', 'guest_wc', 1.9, 0, 3.8, 1.5],
          ['reception', 'Reception & dining', 'reception', 0, 1.5, 3.8, 9.55],
          ['kitchen', 'Kitchen', 'kitchen', 3.8, 1.65, 6.8, 5.1],
          ['bath', 'Bathroom', 'bath', 6.8, 2.95, 8.8, 5.1],
          ['master-bath', 'Master bathroom', 'bath', 8.8, 0.4, 10.3, 3.0],
          ['dressing', 'Dressing', 'utility', 10.3, 0.4, 11.9, 3.0],
          ['master', 'Master bedroom', 'master', 8.8, 3.0, 12.1, 6.3],
          ['corridor', 'Corridor', 'corridor', 3.8, 5.1, 8.8, 6.3],
          ['bedroom-1', 'Bedroom 1', 'bedroom', 3.8, 6.3, 7.1, 9.6],
          ['bedroom-2', 'Bedroom 2', 'bedroom', 7.1, 6.3, 10.4, 9.6],
        ],
        add: [door('master-dressing', [11.1, 3.0])],
      },
    ],
  },
  {
    id: 'aster-residence',
    name: { en: 'Aster Residence', ar: 'أستر ريزيدنس' },
    developer: { en: 'Times Developments', ar: 'تايمز للتطوير العقاري' },
    area: 'new-cairo',
    district: { en: 'Golden Square', ar: 'الجولدن سكوير' },
    units: null,
    finishing: 'core_shell',
    handover: 'Delivered; later phases 2026',
    sources: [{ label: 'Nawy', url: 'https://www.nawy.com/compound/669-aster-residence' }],
    unitTypes: [
      {
        id: '3br-180', code: null, name: { en: '3-bedroom, 180 m²', ar: '3 غرف نوم، 180 م²' }, bedrooms: 3, baths: 3, bua: 180, delivery: 'Delivered',
        source: nawy('/compound/669-aster-residence/property/77394'),
        rooms: [
          ['entrance', 'Entrance hall', 'entrance', 2.07, 3.13, 5.14, 5.75],
          ['guest-wc', 'Guest toilet', 'guest_wc', 5.14, 3.13, 6.54, 5.36],
          ['bath', 'Bathroom', 'bath', 6.54, 3.13, 9.33, 5.36],
          ['master-bath', 'Master bathroom', 'bath', 10.56, 0, 12.51, 2.23],
          ['dressing', 'Dressing', 'utility', 9.61, 2.23, 11.28, 5.47],
          ['master', 'Master bedroom', 'master', 11.28, 2.23, 15.2, 6.59],
          ['lobby', 'Lobby', 'corridor', 9.61, 5.47, 11.28, 6.59],
          ['living', 'Living room', 'living', 3.74, 5.75, 8.21, 10.39],
          ['kitchen', 'Kitchen', 'kitchen', 0, 8.27, 3.74, 10.39],
          ['reception', 'Reception & dining', 'reception', 0, 10.39, 8.21, 14.41],
          ['corridor', 'Corridor', 'corridor', 8.21, 5.36, 9.61, 10.61],
          ['bedroom-1', 'Bedroom 1', 'bedroom', 9.61, 6.59, 13.8, 10.39],
          ['bedroom-2', 'Bedroom 2', 'bedroom', 8.21, 10.61, 12.4, 14.69],
        ],
        drop: ['entry'],
        add: [entry([2.07, 4.44])],
      },
      {
        id: '3br-205', code: null, name: { en: '3-bedroom, 205 m²', ar: '3 غرف نوم، 205 م²' }, bedrooms: 3, baths: 3, bua: 205, delivery: 'Delivered',
        source: nawy('/compound/669-aster-residence/property/62288'),
        printed: { 'bedroom-a': [3.8, 3.9], living: [3.15, 3.7], reception: [4.35, 4.75], 'bedroom-b': [3.9, 3.9], kitchen: [3.1, 2.5], dining: [2.5, 3.6], master: [3.8, 4.1], dressing: [2.65, 2.25], 'master-bath': [2.65, 1.75], bath: [2.25, 1.75] },
        rooms: [
          ['bedroom-a', 'Bedroom 1', 'bedroom', 2.4, 0, 6.2, 3.9],
          ['living', 'Living room', 'living', 6.2, 0.75, 9.35, 4.45],
          ['reception', 'Reception', 'reception', 9.35, 0.75, 13.7, 5.6],
          ['bedroom-b', 'Bedroom 2', 'bedroom', 1.15, 3.9, 5.05, 7.8],
          ['hall', 'Hall', 'corridor', 6.2, 4.45, 9.35, 5.6],
          ['corridor', 'Corridor', 'corridor', 5.05, 3.9, 6.2, 7.8],
          ['bath', 'Bathroom', 'bath', 6.2, 5.6, 8.45, 7.35],
          ['kitchen', 'Kitchen', 'kitchen', 8.45, 5.6, 11.55, 8.1],
          ['dining', 'Dining room', 'reception', 11.55, 5.6, 14.05, 9.2],
          ['master', 'Master bedroom', 'master', 0, 7.8, 3.8, 11.9],
          ['dressing', 'Dressing room', 'utility', 3.8, 7.8, 6.45, 10.05],
          ['master-bath', 'Master bathroom', 'bath', 3.8, 10.05, 6.45, 11.8],
          ['guest-wc', 'Guest toilet', 'guest_wc', 11.55, 9.2, 13.25, 10.9],
        ],
        drop: ['entry'],
        add: [entry([14.05, 7.5]), door('master-dressing', [3.8, 8.9]), door('reception-kitchen', [10.5, 5.6], 0.9)],
      },
    ],
  },
  {
    id: 'azailya',
    name: { en: 'Azailya, SODIC East', ar: 'أزاليا، سوديك إيست' },
    developer: { en: 'SODIC', ar: 'سوديك' },
    area: 'east-cairo',
    district: { en: 'New Heliopolis', ar: 'هليوبوليس الجديدة' },
    units: null,
    finishing: 'core_shell',
    handover: 'Delivered',
    sources: [
      { label: 'SODIC (developer)', url: 'https://www.sodic.com/our-developments/sodic-east' },
      { label: 'Nawy', url: 'https://www.nawy.com/compound/323-azailya' },
    ],
    unitTypes: [
      {
        id: '3br-158', code: null, name: { en: '3-bedroom, 158 m²', ar: '3 غرف نوم، 158 م²' }, bedrooms: 3, baths: 3, bua: 158, delivery: 'Delivered',
        source: nawy('/compound/323-azailya/property/124376'),
        printed: { 'bedroom-1': [3.8, 4.1], bath: [2.4, 2.6], kitchen: [3.6, 2.6], 'guest-wc': [1.7, 1.35], foyer: [2.1, 1.6], reception: [6.35, 5.2], 'master-bath': [2.65, 1.5], closet: [2.8, 1.45], master: [3.8, 4.0], 'bedroom-2': [3.6, 4.0] },
        rooms: [
          ['bedroom-1', 'Bedroom 01', 'bedroom', 0, 0, 3.8, 4.1],
          ['master-bath', 'Master bathroom', 'bath', 0, 4.1, 2.65, 5.6],
          ['closet', 'Closet', 'utility', 0, 5.6, 2.8, 7.05],
          ['master', 'Master bedroom', 'master', 0, 7.05, 3.8, 11.05],
          // The hall comes before the corridor: rooms that touch both open to the hall.
          ['hall', 'Hall', 'corridor', 4.1, 4.1, 7.6, 5.3],
          ['corridor', 'Corridor', 'corridor', 2.8, 4.1, 4.1, 7.05],
          ['bath', 'Bathroom', 'bath', 3.8, 1.5, 6.2, 4.1],
          ['kitchen', 'Kitchen', 'kitchen', 6.2, 1.5, 9.8, 4.1],
          ['guest-wc', 'Guest toilet', 'guest_wc', 10.15, 2.75, 11.85, 4.1],
          ['foyer', 'Foyer', 'entrance', 11.85, 2.5, 13.95, 4.1],
          ['reception', 'Reception & dining', 'reception', 7.6, 4.1, 13.95, 9.3],
          ['bedroom-2', 'Bedroom 02', 'bedroom', 4.1, 5.3, 7.6, 9.3],
        ],
        drop: ['entry', 'bedroom-1-master-bath'],
        add: [entry([13.95, 3.3]), door('corridor-bedroom-1', [3.3, 4.1]), door('corridor-master', [3.3, 7.05]), door('master-bath-closet', [1.3, 5.6]), door('closet-master', [1.4, 7.05])],
      },
    ],
  },
  {
    id: 'promenade-new-cairo',
    name: { en: 'Promenade New Cairo', ar: 'بروميناد القاهرة الجديدة' },
    developer: { en: 'Wadi Degla Developments', ar: 'وادي دجلة للتطوير العقاري' },
    area: 'new-cairo',
    district: { en: 'New Cairo', ar: 'القاهرة الجديدة' },
    units: null,
    finishing: 'core_shell',
    handover: 'Delivered',
    sources: [{ label: 'Nawy', url: 'https://www.nawy.com/compound/828-promenade-new-cairo' }],
    unitTypes: [
      {
        id: 'type-b-225', code: 'Type B', name: { en: '3-bedroom, 225 m² (Type B)', ar: '3 غرف نوم، 225 م² (Type B)' }, bedrooms: 3, baths: 3, bua: 225, delivery: 'Delivered',
        source: { ...nawy('/compound/828-promenade-new-cairo/property/95381'), publisher: 'Wadi Degla sheet, via Nawy' },
        printed: { reception: [5.6, 7.65], kitchen: [2.9, 3.15], 'guest-wc': [1.55, 1.75], 'bedroom-2': [3.85, 5.35], master: [4.14, 4.45], dressing: [1.4, 1.7], 'master-bath': [1.7, 2.6], bath: [1.7, 2.6], 'bedroom-1': [4.25, 4.25], living: [3.15, 4.85], entrance: [1.35, 6.2] },
        rooms: [
          ['bedroom-2', 'Bedroom 02', 'bedroom', 1.45, 0.15, 5.3, 5.5],
          ['reception', 'Reception', 'reception', 5.3, 2.37, 10.9, 10.02],
          ['master', 'Master bedroom', 'master', 0, 5.5, 4.14, 9.95],
          ['master-bath', 'Master bathroom', 'bath', 0, 9.95, 1.7, 12.55],
          ['dressing', 'Dressing room', 'utility', 1.7, 9.95, 3.1, 11.65],
          ['bath', 'Bathroom', 'bath', 2.44, 11.65, 4.14, 14.25],
          ['corridor', 'Corridor', 'corridor', 4.14, 5.5, 5.3, 14.25],
          ['bedroom-1', 'Bedroom 01', 'bedroom', 1.05, 14.25, 5.3, 18.5],
          ['living', 'Living room', 'living', 5.3, 10.02, 8.45, 14.87],
          ['kitchen', 'Kitchen', 'kitchen', 5.3, 14.87, 8.45, 17.77],
          ['entrance', 'Entrance & lobby', 'entrance', 8.45, 10.02, 9.8, 16.22],
          ['guest-wc', 'Guest toilet', 'guest_wc', 8.45, 16.22, 10.0, 17.97],
        ],
        add: [door('master-dressing', [2.4, 9.95])],
      },
      {
        id: 'type-a-180', code: null, name: { en: '3-bedroom, 180 m²', ar: '3 غرف نوم، 180 م²' }, bedrooms: 3, baths: 2, bua: 180, delivery: 'Delivered',
        source: nawy('/compound/828-promenade-new-cairo/property/127516'),
        rooms: [
          ['bedroom-1', 'Bedroom 1', 'bedroom', 1.5, 0, 5.21, 5.21],
          ['bedroom-2', 'Bedroom 2', 'bedroom', 5.21, 0, 8.89, 5.21],
          ['living', 'Living room', 'living', 8.89, 2.01, 13.12, 6.5],
          ['corridor', 'Corridor', 'corridor', 3.93, 5.21, 8.89, 6.5],
          ['reception', 'Reception', 'reception', 8.89, 6.5, 13.12, 13.12],
          ['master', 'Master bedroom', 'master', 0, 5.21, 3.93, 10.98],
          ['master-bath', 'Master bathroom', 'bath', 0, 10.98, 4.49, 13.42],
          ['bath', 'Bathroom', 'bath', 4.49, 6.5, 6.28, 10.68],
          ['kitchen', 'Kitchen', 'kitchen', 6.28, 6.5, 8.89, 10.68],
        ],
        drop: ['entry'],
        add: [entry([9.5, 13.12])],
      },
    ],
  },
  {
    id: 'la-colina',
    name: { en: 'La Colina', ar: 'لا كولينا' },
    developer: { en: 'Capital Hills Developments', ar: 'كابيتال هيلز للتطوير' },
    area: 'sheikh-zayed',
    district: { en: 'Sheikh Zayed City', ar: 'مدينة الشيخ زايد' },
    units: null,
    finishing: 'core_shell',
    handover: '2027',
    sources: [{ label: 'Nawy', url: 'https://www.nawy.com/compound/1080-la-colina' }],
    unitTypes: [
      {
        // The listing's plan prints no sizes: scaled from its own proportions (bedrooms ≈ 3.7 m).
        id: '3br-194', code: null, name: { en: '3-bedroom, 194 m²', ar: '3 غرف نوم، 194 م²' }, bedrooms: 3, baths: 3, bua: 194, delivery: '2027',
        source: nawy('/compound/1080-la-colina/property/123865'),
        rooms: [
          ['dressing', 'Dressing', 'utility', 0.15, 0, 1.95, 1.95],
          ['master-bath', 'Master bathroom', 'bath', 1.95, 0, 4.1, 1.95],
          ['master', 'Master bedroom', 'master', 0.1, 1.95, 4.3, 5.6],
          ['bath', 'Bathroom', 'bath', 4.3, 1.7, 6.0, 4.2],
          ['lobby', 'Lobby', 'corridor', 4.3, 4.2, 6.0, 5.6],
          ['kitchen', 'Kitchen', 'kitchen', 6.0, 1.45, 9.0, 3.8],
          ['living', 'Living room', 'living', 6.0, 3.8, 9.9, 7.3],
          ['guest-wc', 'Toilet', 'guest_wc', 9.0, 1.2, 11.5, 2.45],
          ['passage', 'Passage', 'corridor', 9.0, 2.45, 9.9, 3.8],
          ['entrance', 'Entrance', 'entrance', 11.5, 0.95, 13.9, 2.55],
          ['reception', 'Reception & dining', 'reception', 9.9, 2.55, 13.9, 11.05],
          ['bedroom-1', 'Bedroom 01', 'bedroom', 2.05, 5.6, 5.8, 9.3],
          ['bedroom-2', 'Bedroom 02', 'bedroom', 6.1, 7.3, 9.9, 11.2],
        ],
        drop: ['entry'],
        add: [entry([13.2, 0.95]), door('master-dressing', [1.0, 1.95])],
      },
    ],
  },
]
