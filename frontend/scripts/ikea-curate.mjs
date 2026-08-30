/**
 * Choose the catalogue from the survey.
 *
 *   node scripts/ikea-curate.mjs --survey s.json --out picks.json
 *
 * WHY CURATE AT ALL, when ~1,400 products have a model? Because every asset costs a line in
 * the resolver's system prompt, and that block is how the model selects. 1,200 lines is ~25k
 * tokens of near-identical text, and a model choosing from 1,200 undifferentiated options
 * chooses worse, not better. The goal is the smallest set that can furnish a real flat:
 * every common piece, in a few materials and colours, across the price range.
 *
 * Three rules do the work:
 *   - a quota per KIND, sized by how often a room actually needs that piece;
 *   - at most two SKUs per PRODUCT FAMILY, so twelve POANG colourways cannot eat the quota;
 *   - within a kind, picks are spread evenly across the sorted price range, so the cheap and
 *     the expensive end both survive and a budget instruction has something to move to.
 */
import { readFileSync, writeFileSync } from 'node:fs'

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d }
const SURVEY = arg('survey', 'ikea-survey.json')
const OUT = arg('out', 'ikea-picks.json')

/** Ordered: first match wins, so "dining chair" is a chair before "chair" catches it. */
const KINDS = [
  ['sofa',        /\bsofa\b|chaise longue|loveseat/i,                    16],
  ['armchair',    /armchair|easy chair|wing chair/i,                     12],
  ['stool',       /stool|pouffe|footstool|ottoman/i,                      8],
  ['dining_table',/dining table|\btable\b.*\bdining\b/i,                  8],
  ['dining_chair',/dining chair|\bchair\b.*(dining|kitchen)/i,            8],
  ['chair',       /\bchair\b/i,                                          10],
  ['coffee_table',/coffee table|nest of tables/i,                        10],
  ['side_table',  /side table|bedside|nightstand|nest table/i,           10],
  ['desk',        /\bdesk\b/i,                                            6],
  ['tv_bench',    /tv bench|tv unit|media unit/i,                         8],
  ['shelf',       /bookcase|shelf|shelving|shelv/i,                      12],
  ['cabinet',     /cabinet|sideboard|chest of|drawer|console/i,          12],
  ['wardrobe',    /wardrobe/i,                                            6],
  ['bed',         /bed frame|\bbed\b|day-bed|daybed/i,                   12],
  ['rug',         /\brug\b|carpet/i,                                     16],
  ['floor_lamp',  /floor lamp|floor uplighter/i,                         10],
  ['table_lamp',  /table lamp|work lamp|desk lamp/i,                     10],
  ['ceiling',     /pendant lamp|ceiling lamp|chandelier/i,               10],
  ['mirror',      /mirror/i,                                              6],
  ['art',         /picture|poster|frame|wall decoration|artwork/i,        8],
  ['plant',       /plant|pot\b|planter/i,                                10],
  ['decor',       /vase|bowl|candle|clock|basket|tray|sculpture|book end/i, 12],
  ['curtain',     /curtain|blind/i,                                       8],
  ['storage_box', /box\b|crate|storage bag|organiser/i,                   6],
]

/**
 * Accessories that name the furniture they belong to, and so classify as it. Six of the first
 * sixteen "sofas" were sofa COVERS -- textiles with no mesh of a sofa in them -- and the model
 * duly placed one as seating. "with underframe" is a real product; "Underframe" alone is a part.
 */
const ACCESSORY = [' cover ', ' covers ', 'children', 'junior', ' doll', 'spare part', ' legs ', ' leg ', 'frame only', 'table top', 'add-on', 'extension unit', ' insert ', 'shower', 'toilet', ' bath']
const OUTDOOR = [' outdoor', 'garden', 'balcony', 'solar powered']
const isAccessory = (t) => { const s = ` ${t.toLowerCase()} `; // Outdoor pieces classify as indoor furniture on title alone, and the model duly put a
  // garden sofa and a patio coffee table in a living room. 'in/outdoor' textiles are fine.
  if (OUTDOOR.some((w) => s.includes(w)) && !s.includes('in/outdoor')) return true
  return ACCESSORY.some((w) => s.includes(w)) || (s.includes('underframe') && !s.includes('with underframe')) }

const kindOf = (t) => (isAccessory(t) ? null : (KINDS.find(([, re]) => re.test(t)) || [null])[0])
/** IKEA product families are the leading ALLCAPS word; colourways share it. */
const familyOf = (t) => t.split(/[\s,/]/)[0].toUpperCase()


/**
 * ARCHETYPE COVERAGE. Price spread alone produces a catalogue that cannot dress a room to a
 * brief: the first pass left "pale oak + cream" with no table lamp and no bedside, so a
 * reference asking for that look could never be satisfied and could never be scored either.
 * Each look below has to be completable across the core categories, or it is not a target we
 * can test against -- and one candidate look, cane and rattan, is dropped here rather than
 * faked: the whole IKEA Egypt range has no rattan sofa and no natural-fibre rug.
 *
 * The looks are deliberately disjoint; measured against the built catalogue they share at
 * most 8% of their products, so a design that follows one is distinguishable from a design
 * that follows another. That separation is the entire reason references can be graded.
 */
const LOOKS = {
  'dark-leather': /leather|bomstad|brown|black|anthracite/i,
  'pale-oak':     /oak|birch|beige|natural|ivory|off-white/i,
  'white-glass':  /white|glass|chrome|steel/i,
  'soft-grey':    /grey|gray/i,
}
/** Without these a look cannot furnish a living room or a bedroom. */
const LOOK_CORE = ['sofa', 'armchair', 'coffee_table', 'side_table', 'rug', 'floor_lamp', 'table_lamp', 'shelf']
const PER_LOOK = 2

function fillLookGaps(picks, rows) {
  const chosen = new Set(picks.map((p) => p.retailer_sku))
  // "soft-grey" must not be satisfied by black, or it collapses into "dark-leather".
  const matches = (look, r) => LOOKS[look].test(r.title + ' ' + r.url) && !(look === 'soft-grey' && /black|anthracite/i.test(r.title + ' ' + r.url))
  let added = 0
  for (const look of Object.keys(LOOKS)) {
    for (const kind of LOOK_CORE) {
      const have = picks.filter((p) => p.kind === kind && matches(look, p)).length
      if (have >= PER_LOOK) continue
      const pool = rows.filter((r) => !chosen.has(r.retailer_sku) && kindOf(r.title) === kind && matches(look, r) && Number(r.price ?? r.price_egp) > 0)
      for (const r of pool.slice(0, PER_LOOK - have)) {
        picks.push({ ...r, kind, addedFor: look })
        chosen.add(r.retailer_sku)
        added++
      }
      const still = PER_LOOK - have - Math.min(pool.length, PER_LOOK - have)
      if (still > 0) console.log(`  ! ${look} / ${kind}: short by ${still} — nothing in the range matches`)
    }
  }
  console.log(`
look coverage: added ${added} products to complete ${Object.keys(LOOKS).length} looks`)
  return picks
}

const rows = JSON.parse(readFileSync(SURVEY, 'utf8')).filter((r) => r.models?.length)
const priceOf = (r) => Number(r.price ?? r.price_egp ?? 0)

const byKind = {}
for (const r of rows) { const k = kindOf(r.title); if (k) (byKind[k] ??= []).push(r) }

const picks = []
for (const [kind, , quota] of KINDS) {
  const pool = (byKind[kind] ?? []).filter((r) => priceOf(r) > 0).sort((a, b) => priceOf(a) - priceOf(b))
  if (!pool.length) { console.log(`${kind.padEnd(13)}   0/${quota}  (nothing in the pricebook)`); continue }
  // Walk the price-sorted pool at an even stride, keeping at most two per family, and take
  // whatever the stride skipped if the family cap left the quota short.
  const perFamily = {}
  const take = (r) => {
    const f = familyOf(r.title)
    if ((perFamily[f] ?? 0) >= 2) return false
    perFamily[f] = (perFamily[f] ?? 0) + 1
    picks.push({ ...r, kind })
    return true
  }
  const stride = Math.max(1, pool.length / quota)
  const chosen = new Set()
  for (let i = 0; picks.filter((p) => p.kind === kind).length < quota && i < pool.length; i++) {
    const idx = Math.min(pool.length - 1, Math.round(i * stride))
    if (chosen.has(idx)) continue
    chosen.add(idx)
    take(pool[idx])
  }
  for (const r of pool) { if (picks.filter((p) => p.kind === kind).length >= quota) break; if (!chosen.has(pool.indexOf(r))) take(r) }
  const got = picks.filter((p) => p.kind === kind)
  const ps = got.map(priceOf)
  console.log(`${kind.padEnd(13)} ${String(got.length).padStart(3)}/${quota}  of ${String(pool.length).padStart(4)} available   EGP ${Math.min(...ps).toLocaleString()} – ${Math.max(...ps).toLocaleString()}`)
}

fillLookGaps(picks, rows)
writeFileSync(OUT, JSON.stringify(picks, null, 1))
console.log(`\n${picks.length} products selected from ${rows.length} with models -> ${OUT}`)
