import type { Material, WrightAsset } from './wright-types'
import { EDITORIAL_BRIEF_KEY } from './direction-status'

export { EDITORIAL_BRIEF_KEY }
export const EDITORIAL_IMAGE = '/editorial/wright-living-directions-v1.webp'

export type PreferenceAxis = 'expression' | 'warmth' | 'light' | 'decoration' | 'tactility' | 'locality'
export type PreferenceVector = Record<PreferenceAxis, number>

export interface EditorialOption {
  id: string
  label: string
  note: string
  cell: number
  axis: PreferenceAxis
  value: -1 | 1
}

export interface EditorialPair {
  id: PreferenceAxis
  eyebrow: string
  question: string
  options: [EditorialOption, EditorialOption]
}

export interface EditorialBrief {
  version: 1
  completedAt: string
  collectionId: string
  collectionName: string
  summary: string
  selections: Record<PreferenceAxis, string>
  vector: PreferenceVector
  palette: { floor: Material; wall: Material; accent: Material }
  anchorKeys: string[]
  supportingKeys: string[]
  referenceLabels: string[]
  provenance: {
    kind: 'wright_generated_study'
    asset: string
    createdAt: '2026-08-31'
    note: string
  }
}

export const EDITORIAL_PAIRS: EditorialPair[] = [
  {
    id: 'expression', eyebrow: 'Atmosphere', question: 'Which room would you rather come home to?',
    options: [
      { id: 'quiet', label: 'Quiet restraint', note: 'Calm composition, space to breathe', cell: 0, axis: 'expression', value: -1 },
      { id: 'expressive', label: 'Expressive layers', note: 'Art, colour and collected character', cell: 1, axis: 'expression', value: 1 },
    ],
  },
  {
    id: 'warmth', eyebrow: 'Temperature', question: 'Which material temperature feels more like you?',
    options: [
      { id: 'warm_earthy', label: 'Warm and earthy', note: 'Clay, timber and sun-softened neutrals', cell: 4, axis: 'warmth', value: 1 },
      { id: 'cool_crisp', label: 'Cool and crisp', note: 'Stone, soft grey and graphic contrast', cell: 9, axis: 'warmth', value: -1 },
    ],
  },
  {
    id: 'light', eyebrow: 'Light', question: 'How should the room hold light?',
    options: [
      { id: 'light_airy', label: 'Light and airy', note: 'Open, pale and naturally luminous', cell: 2, axis: 'light', value: 1 },
      { id: 'dark_dramatic', label: 'Dark and intimate', note: 'Low contrast light and enveloping depth', cell: 3, axis: 'light', value: -1 },
    ],
  },
  {
    id: 'decoration', eyebrow: 'Composition', question: 'Which level of detail feels intentional?',
    options: [
      { id: 'clean_lined', label: 'Clean-lined', note: 'Few strong forms, carefully spaced', cell: 6, axis: 'decoration', value: -1 },
      { id: 'decorative_collected', label: 'Decorative and collected', note: 'History, pattern and objects with stories', cell: 7, axis: 'decoration', value: 1 },
    ],
  },
  {
    id: 'tactility', eyebrow: 'Surface', question: 'What should the room feel like up close?',
    options: [
      { id: 'natural_tactile', label: 'Natural and tactile', note: 'Woven fibre, wood grain and hand-finished walls', cell: 8, axis: 'tactility', value: 1 },
      { id: 'polished', label: 'Polished and precise', note: 'Smooth stone, metal and tailored upholstery', cell: 10, axis: 'tactility', value: -1 },
    ],
  },
  {
    id: 'locality', eyebrow: 'Point of view', question: 'Where should the room’s character come from?',
    options: [
      { id: 'rooted_local', label: 'Rooted here', note: 'Contemporary Cairo with craft and memory', cell: 5, axis: 'locality', value: 1 },
      { id: 'international', label: 'International contemporary', note: 'Cosmopolitan forms with a quiet local edit', cell: 11, axis: 'locality', value: -1 },
    ],
  },
]

const COLLECTIONS: Array<{ id: string; name: string; weights: PreferenceVector; summary: string; palette: EditorialBrief['palette'] }> = [
  { id: 'warm-modern', name: 'Warm Modern', weights: { expression: -0.25, warmth: 1, light: 0.35, decoration: -0.45, tactility: 0.65, locality: 0.1 }, summary: 'Soft architecture, warm timber and relaxed clean lines, with enough texture to keep restraint from feeling anonymous.', palette: { floor: { name: 'warm natural oak', color: '#a77d52' }, wall: { name: 'warm chalk plaster', color: '#e8dfd1' }, accent: { name: 'aged brass', color: '#8b6a42' } } },
  { id: 'cairo-collected', name: 'Cairo Collected', weights: { expression: 0.45, warmth: 0.65, light: 0.05, decoration: 1, tactility: 0.65, locality: 1 }, summary: 'A contemporary Cairo room layered with timber, stone, brass and objects that feel inherited rather than themed.', palette: { floor: { name: 'smoked oak', color: '#805f43' }, wall: { name: 'sand lime plaster', color: '#d8c4a5' }, accent: { name: 'antique brass', color: '#806037' } } },
  { id: 'mediterranean-modern', name: 'Mediterranean Modern', weights: { expression: 0.1, warmth: 0.8, light: 1, decoration: 0.1, tactility: 0.9, locality: 0.5 }, summary: 'Sun-washed plaster, pale stone and woven texture with generous light and a relaxed Egyptian coastal sensibility.', palette: { floor: { name: 'pale limestone', color: '#c9bea8' }, wall: { name: 'sun-washed lime plaster', color: '#eee4d2' }, accent: { name: 'terracotta', color: '#a96649' } } },
  { id: 'quiet-natural', name: 'Quiet Natural', weights: { expression: -1, warmth: 0.4, light: 0.8, decoration: -0.9, tactility: 0.8, locality: -0.1 }, summary: 'Low contrast, pale woods and deliberate negative space, softened by linen, wool and visible natural grain.', palette: { floor: { name: 'pale oak', color: '#bea17c' }, wall: { name: 'soft mineral white', color: '#ece8df' }, accent: { name: 'natural linen', color: '#b6a990' } } },
  { id: 'tailored-classic', name: 'Tailored Classic', weights: { expression: 0, warmth: 0.25, light: -0.2, decoration: 0.9, tactility: -0.15, locality: 0.15 }, summary: 'Symmetry, richer wood and tailored upholstery, edited so the room feels composed rather than period-perfect.', palette: { floor: { name: 'dark herringbone oak', color: '#75563e' }, wall: { name: 'warm ivory moulding', color: '#e3d8c5' }, accent: { name: 'bronzed metal', color: '#73563e' } } },
  { id: 'sculptural-contemporary', name: 'Sculptural Contemporary', weights: { expression: 0.9, warmth: -0.2, light: 0.05, decoration: -0.25, tactility: -0.7, locality: -0.65 }, summary: 'Confident forms, controlled contrast and one or two art-led focal pieces against a precise architectural backdrop.', palette: { floor: { name: 'cool grey oak', color: '#8d877e' }, wall: { name: 'gallery white', color: '#e7e6e1' }, accent: { name: 'blackened steel', color: '#353432' } } },
  { id: 'color-craft', name: 'Colour and Craft', weights: { expression: 1, warmth: 0.45, light: 0.15, decoration: 0.75, tactility: 0.8, locality: 0.65 }, summary: 'An edited mix of colour, patterned textile and handmade surface, with enough calm architecture to keep it legible.', palette: { floor: { name: 'warm oak', color: '#9a714b' }, wall: { name: 'soft ochre plaster', color: '#d8b579' }, accent: { name: 'deep olive', color: '#54553f' } } },
]

const axes: PreferenceAxis[] = ['expression', 'warmth', 'light', 'decoration', 'tactility', 'locality']

function anchorScore(asset: WrightAsset, vector: PreferenceVector): number {
  const text = `${asset.name} ${asset.category}`.toLowerCase()
  const positive = [
    ...(vector.warmth > 0 ? ['beige', 'brown', 'golden', 'oak', 'rattan', 'natural'] : ['white', 'grey', 'black', 'metal']),
    ...(vector.expression > 0 ? ['green', 'yellow', 'turquoise', 'stockholm', 'pattern'] : ['beige', 'white', 'natural', 'light grey']),
    ...(vector.tactility > 0 ? ['rattan', 'wood', 'wool', 'oak', 'linen'] : ['metal', 'glass', 'white', 'black']),
  ]
  return positive.reduce((score, token) => score + (text.includes(token) ? 1 : 0), 0) + (asset.price_egp ? 0.1 : 0)
}

export function buildEditorialBrief(selectionIds: Partial<Record<PreferenceAxis, string>>, assets: WrightAsset[]): EditorialBrief {
  const selections = {} as Record<PreferenceAxis, string>
  const vector = Object.fromEntries(axes.map((axis) => [axis, 0])) as PreferenceVector
  const referenceLabels: string[] = []
  for (const pair of EDITORIAL_PAIRS) {
    const option = pair.options.find((candidate) => candidate.id === selectionIds[pair.id]) ?? pair.options[0]
    selections[pair.id] = option.id
    vector[pair.id] = option.value
    referenceLabels.push(`${pair.eyebrow}: ${option.label}`)
  }
  const collection = [...COLLECTIONS].sort((left, right) => {
    const score = (candidate: typeof left) => axes.reduce((total, axis) => total + candidate.weights[axis] * vector[axis], 0)
    return score(right) - score(left)
  })[0]!
  const pick = (categories: string[]) => assets
    .filter((asset) => categories.includes(asset.category) && Boolean(asset.glb_url))
    .sort((left, right) => anchorScore(right, vector) - anchorScore(left, vector) || (left.price_egp ?? Infinity) - (right.price_egp ?? Infinity))
    .slice(0, 1)
    .map((asset) => asset.key)
  const anchorKeys = [['sofa'], ['armchair'], ['rug']].flatMap(pick)
  const supportingKeys = [['table'], ['console', 'shelf'], ['floor_lamps', 'lamp']].flatMap(pick)
  return {
    version: 1, completedAt: new Date().toISOString(), collectionId: collection.id,
    collectionName: collection.name, summary: collection.summary, selections, vector,
    palette: collection.palette, anchorKeys, supportingKeys, referenceLabels,
    provenance: {
      kind: 'wright_generated_study', asset: EDITORIAL_IMAGE, createdAt: '2026-08-31',
      note: 'Synthetic Wright editorial study generated for this experiment; no third-party editorial photography.',
    },
  }
}

export function readEditorialBrief(): EditorialBrief | null {
  if (typeof window === 'undefined') return null
  try {
    const value = JSON.parse(localStorage.getItem(EDITORIAL_BRIEF_KEY) ?? 'null') as EditorialBrief | null
    return value?.version === 1 ? value : null
  } catch { return null }
}

export function saveEditorialBrief(brief: EditorialBrief): void {
  localStorage.setItem(EDITORIAL_BRIEF_KEY, JSON.stringify(brief))
  localStorage.setItem('wright.pascal.profile', brief.collectionId)
  const decisions = (() => { try { const value = JSON.parse(localStorage.getItem('wright.pascal.decisions') ?? '[]'); return Array.isArray(value) ? value : [] } catch { return [] } })()
  localStorage.setItem('wright.pascal.decisions', JSON.stringify([
    ...decisions.filter((decision: unknown) => typeof decision !== 'string' || !decision.startsWith('editorial_direction=')),
    `editorial_direction=${brief.collectionName}; ${brief.referenceLabels.join('; ')}`,
  ].slice(-24)))
}
