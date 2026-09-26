/**
 * Hand tags for IKEA product families: the form dimensions (line, visual weight, ornament,
 * formality) that names and colourways can't tell us. One row per family covers every product
 * in it (a STOCKHOLM sofa and a STOCKHOLM sideboard share a design language).
 *
 * Tagged by hand from the families' known designs, not from photos — source `hand`, weighted
 * below authored tags. Families not listed get form tags only from their words. Verify against
 * product images (or vision, when the testing budget exists) before trusting a single row.
 *
 * Values: [line, weight, ornament, formality], each −1…+1
 *   line: rectilinear ↔ curved · weight: light, leggy ↔ grounded, heavy
 *   ornament: plain ↔ detailed · formality: relaxed, low ↔ upright, formal
 */
export type FamilyForm = readonly [line: number, weight: number, ornament: number, formality: number]

export const IKEA_FAMILIES: Record<string, FamilyForm> = {
  // Sofas and armchairs
  STOCKHOLM: [0.2, 0.1, 0.1, 0.4],
  KIVIK: [-0.2, 0.6, -0.6, -0.5],
  VIMLE: [-0.5, 0.6, -0.7, -0.3],
  EKTORP: [0.3, 0.5, 0.2, 0.1],
  LANDSKRONA: [-0.4, -0.3, 0.3, 0.3],
  HYLTARP: [-0.3, -0.3, -0.3, 0.3],
  GLOSTAD: [-0.5, 0.3, -0.8, -0.2],
  FRIHETEN: [-0.6, 0.6, -0.8, -0.4],
  KLIPPAN: [-0.2, 0.4, -0.8, -0.3],
  'SÖDERHAMN': [-0.6, 0.3, -0.8, -0.7],
  SMEDSTORP: [-0.3, -0.4, -0.3, 0.2],
  'ÄPPLARYD': [0.5, 0.3, -0.5, -0.3],
  STRANDMON: [0.3, 0.3, 0.6, 0.7],
  'POÄNG': [0.7, -0.5, -0.4, -0.4],
  VEDBO: [0.5, -0.2, -0.2, 0.3],
  LINANÄS: [-0.4, 0.3, -0.7, -0.3],
  HOLMERUD: [-0.5, -0.2, -0.6, 0],
  ESKILSTUNA: [-0.3, 0.4, -0.5, -0.2],
  // Dining tables and chairs
  SKOGSTA: [-0.5, 0.6, -0.3, -0.2],
  DANDERYD: [-0.3, -0.2, -0.5, 0.1],
  LISABO: [-0.3, -0.5, -0.5, 0],
  'MÖRBYLÅNGA': [-0.4, 0.4, -0.4, 0.2],
  NORDVIKEN: [-0.1, 0, 0.3, 0.2],
  SANDSBERG: [-0.5, -0.4, -0.7, -0.2],
  STEFAN: [-0.2, -0.2, 0.2, 0],
  BERGMUND: [0.2, 0, 0, 0.4],
  KRYLBO: [0.3, -0.1, -0.3, 0.2],
  ODGER: [0.5, -0.2, -0.6, -0.2],
  TEODORES: [-0.2, -0.3, -0.8, -0.3],
  KARLPETTER: [0.2, -0.3, -0.5, 0.1],
  'MÅRENÄS': [0.4, -0.1, -0.4, 0.2],
  TOBIAS: [0.4, -0.5, -0.3, 0],
  PINNTORP: [-0.2, -0.2, 0.2, 0],
  DOCKSTA: [0.8, 0, -0.6, 0.2],
  'NÄSINGE': [0.2, 0, -0.3, 0.2],
  EKEDALEN: [-0.2, 0, 0.1, 0.2],
  INGATORP: [0.1, 0, 0.3, 0.2],
  // Coffee, side and bedside tables
  LACK: [-0.7, 0, -0.9, -0.3],
  VITTSJÖ: [-0.6, -0.7, -0.6, 0],
  LISTERBY: [-0.3, 0.3, -0.3, 0],
  'ÄSPERÖD': [-0.3, -0.5, -0.5, 0.1],
  HOL: [-0.7, 0.3, 0.1, -0.4],
  TINGBY: [-0.7, -0.2, -0.9, -0.4],
  BORGEBY: [0.6, -0.3, -0.4, 0],
  GLADOM: [0.7, -0.4, -0.7, -0.2],
  BURVIK: [0.6, -0.4, -0.6, -0.3],
  GUTTANE: [-0.3, 0.1, -0.5, 0],
  // Storage, sideboards, TV benches
  HEMNES: [-0.4, 0.4, 0.4, 0.3],
  BRIMNES: [-0.6, 0, -0.7, -0.2],
  'BESTÅ': [-0.7, 0.3, -0.8, 0],
  HAUGA: [-0.4, 0, -0.1, 0.1],
  'IDANÄS': [0, 0, 0.2, 0.3],
  HAVSTA: [-0.4, 0.5, 0.4, 0.3],
  TONSTAD: [0.2, -0.1, -0.3, 0.2],
  VIHALS: [-0.6, 0, -0.8, -0.2],
  SKRUVBY: [-0.4, 0, 0.1, 0],
  'FRYKSÅS': [0.3, 0, 0.3, -0.3],
  BAGGEBO: [-0.6, -0.6, -0.5, -0.2],
  KALLAX: [-0.9, 0.3, -0.9, -0.3],
  'BILLY OXBERG': [-0.6, 0.3, 0.1, 0.1],
  EKET: [-0.8, 0, -0.9, -0.2],
  LOMMARP: [-0.3, -0.2, 0.3, 0.2],
  'JÄTTESTA': [-0.5, 0, 0.2, 0.1],
  'RÅDMANSÖ': [0.3, 0.1, 0.4, -0.2],
  FJÄLLBO: [-0.6, -0.3, -0.4, -0.3],
  'BYÅS': [-0.7, -0.4, -0.8, -0.2],
  LANESUND: [-0.4, 0.3, 0.3, 0.1],
  'STOCKHOLM TV': [0.2, 0.1, 0.1, 0.4],
  // Beds, wardrobes, dressers
  MALM: [-0.7, 0.3, -0.9, 0],
  PAX: [-0.8, 0.6, -0.7, 0],
  'PAX GRIMO': [-0.8, 0.6, -0.8, 0],
  'PAX HASVIK': [-0.8, 0.6, -0.9, 0],
  'PAX FORSAND': [-0.8, 0.6, -0.9, 0],
  'PAX FÄRVIK': [-0.8, 0.5, -0.5, 0.1],
  NORDLI: [-0.7, 0.2, -0.9, -0.1],
  KLEPPSTAD: [-0.7, 0.3, -0.8, -0.2],
  RAKKESTAD: [-0.7, 0.3, -0.8, -0.2],
  SONGESAND: [-0.4, 0.2, 0.1, 0.1],
  BRUSALI: [-0.6, 0.2, -0.6, -0.1],
  NORDKISA: [-0.4, -0.2, 0.2, -0.3],
  VISTHUS: [-0.6, 0.4, -0.5, 0],
  // Desks
  MITTZON: [-0.6, -0.2, -0.8, 0.1],
  'IDÅSEN': [-0.6, 0.1, -0.7, 0.2],
  TROTTEN: [-0.6, -0.2, -0.8, 0],
  MICKE: [-0.6, 0, -0.9, -0.2],
  LAGKAPTEN: [-0.7, -0.3, -0.9, -0.2],
  ALEX: [-0.7, 0, -0.9, -0.2],
  LINNMON: [-0.7, -0.3, -0.9, -0.2],
  HEKTAR: [0, -0.2, -0.3, -0.2],
}

/** The family of an IKEA title: its leading upper-case words ("PAX GRIMO wardrobe" → "PAX GRIMO"). */
export function ikeaFamily(title: string): string {
  const words: string[] = []
  for (const w of title.split(/\s+/)) {
    if (w !== w.toUpperCase() || !/\p{Lu}/u.test(w)) break
    words.push(w)
  }
  return words.join(' ')
}

/** The most specific listed family for a title ("PAX GRIMO" before "PAX", "LAGKAPTEN ALEX" → "LAGKAPTEN"). */
export function familyForm(title: string): { family: string; form: FamilyForm } | undefined {
  const words = ikeaFamily(title).split(' ').filter(Boolean)
  for (let n = words.length; n > 0; n--) {
    const f = words.slice(0, n).join(' ')
    const form = IKEA_FAMILIES[f]
    if (form) return { family: f, form }
  }
  return undefined
}
