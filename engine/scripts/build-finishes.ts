/**
 * The finishes a room is built from (docs/goal-unit-page.md §1, §4): every material a real product
 * from an Egyptian store, each with its price, link and the date it was checked.
 *   - backend/data/prices/manual.json: read by hand in a browser (tiles' First Choice price, ACs,
 *     Jotun paint by can size, the gypsum board spec);
 *   - the store snapshots: Shabana doors, downlights, switches and GLC paint; IKEA curtains.
 * Sold-out products are left out. Writes data/finishes.json (run as part of `npm run data`).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FinishFile, type FinishProduct } from '../src/unit/finish-types'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const prices = resolve(root, 'backend', 'data', 'prices')
const json = (f: string) => JSON.parse(readFileSync(resolve(prices, f), 'utf8'))

interface Row { retailer_sku: string; title: string; url: string; price_egp: number; image: string | null; availability?: string | null; checked?: string }
const snap = (f: string) => {
  const d = json(f) as { scraped_at: string; rows: Row[] }
  return { checked: d.scraped_at.slice(0, 10), rows: d.rows.filter((r) => r.price_egp > 0 && r.availability !== 'out_of_stock') }
}
const shabana = snap('shabana.json')
const ariika = snap('ariika.json')
const ikea = snap('ikea_eg.json')
const manual = json('manual.json') as { checked: string; rows: (Record<string, unknown> & { id: string; decision: string })[] }

const out: FinishProduct[] = []
const tidy = (s: string) => s.replace(/\s+/g, ' ').replace(/–/g, '—').trim()

// Hand-read products, with the tier each sits in.
const TIER: Record<string, FinishProduct['tier'][]> = {
  'ac.tornado.th-c12bee': ['essential'], 'ac.fresh.fufw12c': ['essential'], 'ac.lg.s4-c12rzaaa': ['essential'], 'ac.carrier.53khct12': ['comfort'],
  'ac.haier.hsu-12kcric': ['comfort'], 'ac.lg.s4-nq12rzaca': ['comfort'], 'ac.beko.bict1220': ['comfort'], 'ac.carrier.kheft12dn': ['premium'], 'ac.sharp.ah-xp12bme': ['premium'],
  'ac.haier.hsu-18kcric': ['essential', 'comfort', 'premium'], 'ac.haier.hsu-24kcric': ['comfort', 'premium'], 'ac.carrier.53khct24': ['essential'],
  'paint.jotun.fenomastic-matt-9l': ['premium'], 'paint.jotun.fenomastic-matt-3l': ['comfort'], 'paint.jotun.royal-velvet-3l': ['premium'], 'paint.jotun.royal-velvet-1l': ['premium'],
  'tile.cleopatra.alabaster-60': ['essential'], 'tile.cleopatra.savanna-light-grey-60': ['essential'], 'tile.cleopatra.stone-beige-60': ['essential'], 'tile.cleopatra.sky-ivory-60': ['essential'],
  'tile.cleopatra.bianco-radiante-matt-60x120': ['comfort'], 'tile.cleopatra.paladiana-60x120': ['comfort'], 'tile.cleopatra.sage-ivory-60x120': ['comfort'], 'tile.cleopatra.arena-cemento-60x120': ['comfort'], 'tile.cleopatra.charm-stone-grey-60x120': ['comfort'],
  'tile.cleopatra.paladiana-120': ['premium'], 'tile.cleopatra.charm-stone-grey-120': ['premium'], 'tile.cleopatra.sage-ivory-120': ['premium'],
  'ceiling.knauf.regular-12.5': ['essential', 'comfort', 'premium'],
  'lamp.philips.gu10-essential': ['essential', 'comfort', 'premium'],
}
for (const r of manual.rows) {
  for (const tier of TIER[r.id] ?? []) {
    out.push({
      id: `${r.id}@${tier}`, product: r.id, decision: r.decision as FinishProduct['decision'], tier, name: tidy(String(r.name)), brand: String(r.brand), store: String(r.store),
      url: String(r.url), image: (r.image as string | null) ?? null, price: (r.price as number | null) ?? null, unit: r.unit as FinishProduct['unit'],
      stock: r.stock as FinishProduct['stock'], checked: manual.checked, method: 'read by hand on the store page',
      role: r.role as FinishProduct['role'], litres: r.litres as number | undefined, coverage: r.coverage as number | undefined, hp: r.hp as number | undefined, size: r.size as string | undefined,
      installed: r.installed ? (() => { const i = r.installed as Record<string, [number, number] | string>; const [low, high] = i[tier] as [number, number]; return { low, high, basis: i.basis as string } })() : undefined,
    })
  }
}

// Snapshot products: Shabana and IKEA, by an explicit list so each pick is deliberate.
function fromSnap(s: typeof shabana, sku: string, decision: FinishProduct['decision'], tiers: FinishProduct['tier'][], store: string, brand: string, extra: Partial<FinishProduct> = {}) {
  const r = s.rows.find((x) => x.retailer_sku === sku)
  if (!r) return // sold out or gone since: never offered
  for (const tier of tiers) {
    out.push({
      id: `${decision}.${store === 'IKEA' ? 'ikea' : 'shabana'}.${sku}@${tier}`, product: `${decision}.${sku}`, decision, tier, name: tidy(r.title), brand, store, url: r.url, image: r.image,
      price: r.price_egp, unit: 'piece', stock: 'in', checked: r.checked ?? s.checked, method: r.checked ? 'store search API, re-read by the link audit' : 'store catalogue snapshot', ...extra,
    })
  }
}
// Walls: emulsion by the 9 L can (two coats ≈ 5 m² per litre).
fromSnap(shabana, '132304', 'walls', ['essential'], 'Shabana Stores', 'GLC', { unit: 'can', litres: 9 })
fromSnap(shabana, '72028', 'walls', ['essential'], 'Shabana Stores', 'GLC', { unit: 'can', litres: 9 })
fromSnap(shabana, '72285', 'walls', ['comfort'], 'Shabana Stores', 'GLC', { unit: 'can', litres: 9 })
fromSnap(shabana, '77544', 'walls', ['comfort', 'premium'], 'Shabana Stores', 'GLC', { unit: 'can', litres: 9 })
// Doors: Barry Wood interior doors, per leaf.
for (const sku of ['216910', '131948', '131794']) fromSnap(shabana, sku, 'doors', ['essential'], 'Shabana Stores', 'Barry Wood')
for (const sku of ['165833', '132179', '165931']) fromSnap(shabana, sku, 'doors', ['comfort'], 'Shabana Stores', 'Barry Wood')
for (const sku of ['165760', '165734', '202657']) fromSnap(shabana, sku, 'doors', ['premium'], 'Shabana Stores', 'Barry Wood')
// Lighting: downlights in stock, and an LED strip for a cove.
fromSnap(shabana, '39781', 'spots', ['essential', 'comfort', 'premium'], 'Shabana Stores', 'Philips')
fromSnap(shabana, '38126', 'spots', ['essential', 'comfort', 'premium'], 'Shabana Stores', 'Philips')
// Spot frames, fitted with a GU10 lamp (Carrefour) — single and twin.
fromSnap(shabana, '133818', 'spots', ['essential', 'comfort', 'premium'], 'Shabana Stores', 'Shabana', { role: 'frame', pieces: 1 })
fromSnap(shabana, '133800', 'spots', ['essential', 'comfort', 'premium'], 'Shabana Stores', 'Shabana', { role: 'frame', pieces: 2 })
// Switches and sockets: a switch module and a socket module per collection.
fromSnap(shabana, '8159', 'switches', ['essential'], 'Shabana Stores', 'Bticino', { role: 'switch', set: 'Bticino Matix' })
fromSnap(shabana, '69598', 'switches', ['essential'], 'Shabana Stores', 'Bticino', { role: 'socket', set: 'Bticino Matix' })
fromSnap(shabana, '132914', 'switches', ['essential'], 'Shabana Stores', 'Schneider', { role: 'switch', set: 'Schneider Miluz' })
fromSnap(shabana, '116159', 'switches', ['essential'], 'Shabana Stores', 'Schneider', { role: 'socket', set: 'Schneider Miluz' })
fromSnap(shabana, '201943', 'switches', ['comfort'], 'Shabana Stores', 'Schneider', { role: 'switch', set: 'Schneider New Unica' })
fromSnap(shabana, '201994', 'switches', ['comfort'], 'Shabana Stores', 'Schneider', { role: 'socket', set: 'Schneider New Unica' })
fromSnap(shabana, '68427', 'switches', ['premium'], 'Shabana Stores', 'Bticino', { role: 'switch', set: 'Bticino Classia' })
fromSnap(shabana, '115866', 'switches', ['premium'], 'Shabana Stores', 'Bticino', { role: 'socket', set: 'Bticino Classia' })
// Curtains: IKEA pairs and panels (width in metres per piece; a pair is two).
const CURTAINS: [string, FinishProduct['tier'][], number, number][] = [
  ['80509971', ['essential'], 1.2, 2], ['10548990', ['essential'], 1.45, 2], ['10070262', ['essential'], 2.8, 2],
  ['90390735', ['comfort'], 1.45, 2], ['20499507', ['comfort'], 1.45, 2], ['50232333', ['comfort'], 1.45, 2],
  ['80417815', ['premium'], 1.45, 2], ['30583402', ['premium'], 1.45, 2], ['10601096', ['premium'], 1.45, 2],
]
for (const [sku, tiers, width, pieces] of CURTAINS) fromSnap(ikea, sku, 'curtains', tiers, 'IKEA', 'IKEA', { unit: pieces === 2 ? 'pair' : 'piece', panelWidth: width, pieces })

// A warm LED strip, by the metre, for the premium ceiling's light cove.
fromSnap(shabana, '159776', 'cove', ['premium'], 'Shabana Stores', 'Shabana', { unit: 'piece' })

const cleopatra = snap('cleopatra_store.json')
// Plants: Ariika's artificial trees and plants, the tiers by price.
const plants = (json('ariika.json') as { rows: (Row & { raw_category: string | null })[] }).rows
  .filter((r) => r.raw_category === 'Artificial Plants' && r.price_egp > 0 && r.availability !== 'out_of_stock' && r.image)
  .sort((a, b) => a.price_egp - b.price_egp || a.retailer_sku.localeCompare(b.retailer_sku))
plants.forEach((r, i) => {
  const tier = (['essential', 'comfort', 'premium'] as const)[Math.min(2, Math.floor((i * 3) / plants.length))]
  fromSnap(ariika, r.retailer_sku, 'plants', [tier], 'Ariika', 'Ariika')
})

const file = FinishFile.parse({
  products: out,
  checked: { IKEA: ikea.checked, Ariika: ariika.checked, 'Shabana Stores': shabana.checked, 'Ceramica Cleopatra': cleopatra.checked, 'Cleopatra Ceramics': manual.checked, 'B.TECH': manual.checked, 'Carrefour Egypt': manual.checked },
})
writeFileSync(resolve(root, 'data', 'finishes.json'), `${JSON.stringify(file, null, 1)}\n`)
const by = new Map<string, number>()
for (const p of out) by.set(`${p.decision}/${p.tier}`, (by.get(`${p.decision}/${p.tier}`) ?? 0) + 1)
console.log(`finishes ${out.length}:`, [...by].map(([k, v]) => `${k} ${v}`).join(' · '))
