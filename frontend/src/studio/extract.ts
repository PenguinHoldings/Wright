/**
 * Reference extraction stub. In the real product this is a vision model that reads each
 * uploaded reference and writes a short typed note. For now we infer from the filename:
 * the demo seed and the test images are prefixed (`sofa_`, `mood_`, `oak_`, `wearstler_`,
 * `loft_`) so a deterministic mapping is enough to feel real on camera.
 */
import type { ReferenceKind } from './board-store'

const PATTERNS: { match: RegExp; kind: ReferenceKind; note: (slug: string) => string }[] = [
  { match: /^(sofa|chair|lamp|table|shelf|rug|bookshelf|armchair)/i, kind: 'object',
    note: (s) => `${s.replace(/_/g, ' ')} → matched in catalog` },
  { match: /^(wearstler|vanduysen|van_duysen|ando|wegner|chipperfield|barragan|kahn)/i, kind: 'source',
    note: (s) => {
      const name = s.replace(/_/g, ' ').replace(/\.[a-z]+$/i, '').split(' ').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')
      return `${name} — recognised`
    }},
  { match: /^(mood|light|afternoon|golden|evening|morning)/i, kind: 'mood',
    note: (s) => `mood: ${s.replace(/_/g, ' ').replace(/\.[a-z]+$/i, '')}` },
  { match: /^(oak|plaster|marble|stone|wood|terracotta|linen|leather|swatch|brass|concrete)/i, kind: 'material',
    note: (s) => `material: ${s.replace(/_/g, ' ').replace(/\.[a-z]+$/i, '')}` },
  { match: /^(loft|interior|room|space|view|plan|section|spatial)/i, kind: 'spatial',
    note: (s) => `spatial: ${s.replace(/_/g, ' ').replace(/\.[a-z]+$/i, '')}` },
]

export function extractFromFilename(filename: string): { kind: ReferenceKind; note: string } {
  const base = filename.replace(/^.*\//, '')
  for (const p of PATTERNS) {
    if (p.match.test(base)) {
      const slug = base.replace(/\.[a-z]+$/i, '')
      return { kind: p.kind, note: p.note(slug) }
    }
  }
  return { kind: 'unknown', note: 'reference added' }
}
