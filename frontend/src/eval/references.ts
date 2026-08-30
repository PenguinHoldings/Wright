/**
 * The reference set: five curated photographs, each with a hand-picked answer.
 *
 * A reference is a PHOTO. That is the product: someone pins a picture they like and the agent
 * designs toward it. An eval whose reference is anything else is not testing the thing users
 * do.
 *
 * WHAT WENT WRONG TWICE BEFORE, since both failures shaped this file:
 *
 *   1. The original photos were whole-room shots where the ARCHITECTURE carries the image — a
 *      brick loft with factory windows, a Belgian townhouse. The subject of those pictures is
 *      not buyable, so there was no answer to "what should this have produced", and with no
 *      answer there was nothing to score.
 *   2. The first replacement graded a design by matching colour words against the products it
 *      chose. That grades vocabulary, not design, and it was wrong twice over: it read "red"
 *      out of the fabric name "gunnared", and since 22% of IKEA names state two colours
 *      ("tibbleby beige grey"), one sofa satisfied two looks at once. Both bugs moved the
 *      reported scores by 2-3x — the tell that the measurement was never real.
 *
 * SO THE ANSWER IS WRITTEN DOWN, NOT INFERRED. Each photo was chosen by looking at it, and
 * then the products that answer it were chosen by looking at the catalogue. `expect` is the
 * product this photo is asking for; `accept` are the substitutions a good designer could
 * defend. Nothing is computed from a name at scoring time, so nothing can drift.
 *
 * HOW THE PHOTOS WERE CHOSEN. Every one is furniture-led (the seating is the subject, not the
 * room), unambiguous (one reading, not a mood), and answerable from this catalogue — checked
 * per slot before the photo was kept. A sixth look, cane and rattan, was cut: the range has no
 * rattan sofa and no natural-fibre rug, so no design could have satisfied it, and the search
 * turned up no whole-room rattan photograph worth using either.
 *
 * Photos are from Pexels (free licence, no attribution required), stored at
 * public/refs/looks/, 1200px longest edge.
 */

export interface Slot {
  /** The catalogue category this slot is about. */
  category: string
  /** The product the photo is asking for. */
  expect: string
  /** Substitutions a good designer could defend for this photo. */
  accept?: string[]
}

export interface Reference {
  id: string
  /** Path under public/, sent to the model as the pinned image. */
  image: string
  /** What is in the photograph. Written from looking at it; never sent to the model. */
  shows: string
  /** The brief the photo is sent with. */
  brief: string
  /** A second turn, to check the reference still holds after an edit. */
  followUp: string
  slots: Slot[]
  /** Anything the photo asks for that the catalogue cannot answer. */
  gap?: string
}

export const REFERENCES: Reference[] = [
  {
    id: 'leather-black',
    image: '/refs/looks/leather-black.jpg',
    shows: 'Cognac leather three-seat sofa against a dark wall, black metal-framed coffee table, dark timber, plants.',
    brief: 'furnish the living room in the spirit of this reference',
    followUp: 'add a side table beside the sofa',
    slots: [
      { category: 'sofa', expect: 'sofa.ikea_landskrona', accept: ['sofa.ikea_landskrona_0354', 'sofa.ikea_friheten'] },
      { category: 'armchair', expect: 'armchair.ikea_strandmon' },
      { category: 'table', expect: 'table.ikea_borgeby' },
      { category: 'nightstand', expect: 'nightstand.ikea_burvik', accept: ['nightstand.ikea_tranered', 'nightstand.ikea_lovbacken'] },
      { category: 'console', expect: 'console.ikea_jattesta', accept: ['console.ikea_lack', 'console.ikea_skruvby'] },
      { category: 'floor_lamps', expect: 'floor_lamps.ikea_tagarp', accept: ['floor_lamps.ikea_barlast'] },
      { category: 'rug', expect: 'rug.ikea_tiphede_6757', accept: ['rug.ikea_tiphede', 'rug.ikea_lattbetong'] },
    ],
  },
  {
    id: 'pale-oak',
    image: '/refs/looks/pale-oak.jpg',
    shows: 'Cream bouclé seating on a pale oak floor, small oak stool, off-white walls, no black anywhere.',
    brief: 'furnish the living room to match this reference',
    followUp: 'add a rug under the seating',
    slots: [
      { category: 'sofa', expect: 'sofa.ikea_stockholm', accept: ['sofa.ikea_kivik', 'sofa.ikea_barslov'] },
      { category: 'armchair', expect: 'armchair.ikea_saltsjobaden', accept: ['armchair.ikea_poang_5023', 'armchair.ikea_agen', 'armchair.ikea_oskarshamn'] },
      { category: 'table', expect: 'table.ikea_valnas', accept: ['table.ikea_stockholm'] },
      { category: 'nightstand', expect: 'nightstand.ikea_lack_9028', accept: ['nightstand.ikea_nordkisa'] },
      { category: 'console', expect: 'console.ikea_havsta', accept: ['console.ikea_stockholm', 'console.ikea_lommarp'] },
      { category: 'floor_lamps', expect: 'floor_lamps.ikea_lauters', accept: ['floor_lamps.ikea_vidja'] },
      { category: 'rug', expect: 'rug.ikea_vollerslev', accept: ['rug.ikea_lattbetong', 'rug.ikea_mavinn'] },
    ],
  },
  {
    id: 'white-minimal',
    image: '/refs/looks/white-minimal.jpg',
    shows: 'White chaise and white sideboard on pale tile, chrome legs, sheer blinds, high key, no wood tones.',
    brief: 'design the living room around the mood in this image',
    followUp: 'now the floor and walls to suit it',
    slots: [
      { category: 'sofa', expect: 'sofa.ikea_saltsjobaden', accept: ['sofa.ikea_rocksjon'] },
      { category: 'armchair', expect: 'armchair.ikea_skalboda', accept: ['armchair.ikea_stockholm'] },
      { category: 'table', expect: 'table.ikea_vitteryd', accept: ['table.ikea_lack', 'table.ikea_torsjo'] },
      { category: 'nightstand', expect: 'nightstand.ikea_frotorp', accept: ['nightstand.ikea_lack', 'nightstand.ikea_tingby', 'nightstand.ikea_ammaryd', 'nightstand.ikea_tonstad'] },
      { category: 'console', expect: 'console.ikea_besta', accept: ['console.ikea_hauga', 'console.ikea_havsta', 'console.ikea_brimnes', 'console.ikea_tonstad', 'console.ikea_lettan'] },
      { category: 'floor_lamps', expect: 'floor_lamps.ikea_vidja', accept: ['floor_lamps.ikea_hektogram', 'floor_lamps.ikea_nymane', 'floor_lamps.ikea_uppvind', 'floor_lamps.ikea_lauters'] },
      { category: 'rug', expect: 'rug.ikea_ridstig' },
    ],
  },
  {
    id: 'soft-grey',
    image: '/refs/looks/soft-grey.jpg',
    shows: 'Mid-grey modular sofa with ottoman, brass side table, fluted timber wall, soft contrast — nothing black.',
    brief: 'furnish the living room in the spirit of this reference',
    followUp: 'add a floor lamp beside the seating',
    slots: [
      { category: 'sofa', expect: 'sofa.ikea_applaryd', accept: ['sofa.ikea_ekholma', 'sofa.ikea_kivik', 'sofa.ikea_glostad', 'sofa.ikea_barslov'] },
      { category: 'armchair', expect: 'armchair.ikea_tullsta', accept: ['armchair.ikea_herrakra', 'armchair.ikea_oskarshamn', 'armchair.ikea_stockholm'] },
      { category: 'table', expect: 'table.ikea_sonhult' },
      { category: 'nightstand', expect: 'nightstand.ikea_tingby_9444', accept: ['nightstand.ikea_hemnes'] },
      { category: 'floor_lamps', expect: 'floor_lamps.ikea_hektar', accept: ['floor_lamps.ikea_skottorp'] },
      { category: 'rug', expect: 'rug.ikea_arende', accept: ['rug.ikea_tidtabell'] },
    ],
    // Six slots, not seven. Substituting a white or black bench would make this reference
    // ambiguous with two of the others, which is worse than leaving the slot out.
    gap: 'no grey TV bench in the IKEA Egypt range',
  },
  {
    id: 'green-brass',
    image: '/refs/looks/green-brass.jpg',
    shows: 'Deep green velvet sofa on brass legs, small brass side table, framed print, warm off-white wall.',
    brief: 'design the living room around the mood in this image',
    followUp: 'keep the whole thing under 120,000 EGP',
    slots: [
      { category: 'sofa', expect: 'sofa.ikea_lillesater', accept: ['sofa.ikea_viskafors'] },
      { category: 'table', expect: 'table.ikea_torsjo' },
      { category: 'floor_lamps', expect: 'floor_lamps.ikea_uppvind', accept: ['floor_lamps.ikea_kryssmast'] },
      { category: 'rug', expect: 'rug.ikea_skogsduva', accept: ['rug.ikea_mavinn', 'rug.ikea_hotellrum'] },
      { category: 'armchair', expect: 'armchair.ikea_poang_5023' },
    ],
    // The photo's sofa is velvet; the range has none, and LILLESÄTER is the only green sofa
    // in it. Expect the colour to be matched, not the pile.
    gap: 'no velvet upholstery in the range — LILLESÄTER is the only green sofa',
  },
]

export interface Score {
  /** Slots answered with the expected product or a defensible substitute. */
  hit: number
  /** Slots the model filled with SOMETHING of the right category. */
  filled: number
  answered: { category: string; key: string; exact: boolean }[]
  wrong: { category: string; expected: string; placed: string | null }[]
}

/**
 * Score a design against one reference's answer.
 *
 * Report `hit` and `filled` together. A model that puts a sofa, a rug and a lamp in the room
 * but none of the right ones scores 1.0 filled and 0.0 hit — it built a room and ignored the
 * picture. That pair says something very different from 0.0 on both, which is a model that
 * did not build a room at all.
 *
 * Set membership only: no colour parsing, no name matching, nothing that can drift as the
 * catalogue changes. If a product should count, it goes in `accept` by hand.
 */
export function scoreAgainst(placed: { key: string; category?: string }[], ref: Reference): Score {
  const chosen = new Set(placed.map((p) => p.key))
  const firstOfCategory = new Map<string, string>()
  for (const p of placed) if (p.category && !firstOfCategory.has(p.category)) firstOfCategory.set(p.category, p.key)

  const answered: Score['answered'] = []
  const wrong: Score['wrong'] = []
  for (const s of ref.slots) {
    if (chosen.has(s.expect)) answered.push({ category: s.category, key: s.expect, exact: true })
    else {
      const alt = (s.accept ?? []).find((k) => chosen.has(k))
      if (alt) answered.push({ category: s.category, key: alt, exact: false })
      else wrong.push({ category: s.category, expected: s.expect, placed: firstOfCategory.get(s.category) ?? null })
    }
  }

  return {
    hit: answered.length / ref.slots.length,
    filled: ref.slots.filter((s) => firstOfCategory.has(s.category)).length / ref.slots.length,
    answered,
    wrong,
  }
}

/**
 * The control run: the same brief with NO photo attached. Its `hit` is the chance level — what
 * the model scores by picking sensible furniture without ever seeing the reference. A photo
 * that does not beat its own control is not being used, whatever the raw score looks like.
 */
export const CONTROL_BRIEF = 'furnish the living room'
