/**
 * The AI designer on top of a real bill (docs/archive/REWORK.md §2.5): answers about costs, quantities and
 * services come from the compiled bill and package — never from model arithmetic. `billAnswer`
 * returns plain text whose first line is a complete answer (the stand-in designer says it as is;
 * a model paraphrases it). `suggestions` gives the composer three useful next asks.
 */
import { computeBom, type Trade } from '../bom'
import type { ResolvedDesign } from '../resolve'
import { GRADE_LABEL, type Design } from '../types'
import { styleSummary } from '../taste/design'
import { computeBoq, BOQ_TRADES, type BoqTrade } from './boq'
import { countPoints, POINT_LABEL, servicePoints } from './services'

const egp = (n: number) => `EGP ${Math.round(n).toLocaleString('en-US')}`

/** Words people use → a bill-of-quantities trade. */
const TRADE_WORDS: [RegExp, BoqTrade][] = [
  [/electric|socket|switch|light point|wiring/i, 'Electrical'], [/plumb|pipe|water|drain/i, 'Plumbing'],
  [/plaster/i, 'Plastering'], [/waterproof/i, 'Waterproofing'], [/floor|tile|porcelain|parquet|skirting/i, 'Floors'],
  [/paint|wall finish/i, 'Paint'], [/gypsum|ceiling/i, 'Gypsum'], [/window|aluminium|aluminum/i, 'Aluminium'],
  [/door/i, 'Doors'], [/kitchen|counter|worktop/i, 'Kitchen'], [/bath|sanitary|toilet|shower/i, 'Bathrooms'],
  [/\bac\b|air.?con|split unit|cooling/i, 'AC'],
]

export function tradeFromText(text: string): BoqTrade | undefined {
  return TRADE_WORDS.find(([re]) => re.test(text))?.[1]
}

export function billAnswer(r: ResolvedDesign, opts: { roomId?: string; trade?: string } = {}): string {
  const bom = computeBom(r)
  const boq = computeBoq(r)
  const trade = BOQ_TRADES.find((t) => t.toLowerCase() === opts.trade?.toLowerCase()) ?? (opts.trade ? tradeFromText(opts.trade) : undefined)
  const room = opts.roomId ? r.rooms.find((x) => x.room.id === opts.roomId) : undefined
  if (opts.roomId && !room) throw new Error(`Unknown room ${opts.roomId}. Rooms: ${r.rooms.map((x) => x.room.id).join(', ')}`)

  if (room) {
    const pts = servicePoints(r).filter((p) => p.roomId === room.room.id)
    const counts = countPoints(pts)
    // What people ask about first: sockets, AC, lights — then the rest.
    const ORDER = ['socket', 'ac', 'light', 'pendant', 'spot', 'socket_counter', 'data', 'tv', 'switch']
    const rank = (k: string) => (ORDER.includes(k) ? ORDER.indexOf(k) : 99)
    const list = Object.entries(counts).sort((a, b) => rank(a[0]) - rank(b[0])).map(([k, n]) => `${n} × ${POINT_LABEL[k as keyof typeof POINT_LABEL].toLowerCase()}`)
    const furniture = Object.values(room.furniture).reduce((s, e) => s + (e?.price_egp ?? 0), 0)
    const first = `${room.room.name} (${GRADE_LABEL[room.grade]}): furniture about ${egp(furniture)}; services ${list.slice(0, 4).join(', ') || 'none'}.`
    return [first, `All points: ${list.join(', ')}.`, 'Positions and heights are on the electrical and plumbing plans in the Wright package.'].join('\n')
  }
  if (trade) {
    const lines = boq.lines.filter((l) => l.trade === trade)
    const first = `${trade}: ${egp(boq.byTrade[trade])} in materials over ${lines.length} lines (labour priced by the contractor).`
    return [first, ...lines.map((l) => `- ${l.code} ${l.item}: ${l.qty} ${l.unit} × ${egp(l.materialRate)} = ${egp(l.materialTotal)}${l.estimate ? ' (estimate)' : ''}`)].join('\n')
  }
  const trades = (Object.entries(bom.byTrade) as [Trade, number][]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  const first = `The whole home comes to about ${egp(bom.total)} (${egp(bom.perM2)}/m² over ${Math.round(bom.area)} m²); the biggest parts are ${trades.slice(0, 3).map(([t, v]) => `${t.toLowerCase()} ${egp(v)}`).join(', ')}.`
  return [first, ...trades.map(([t, v]) => `- ${t}: ${egp(v)}`), `${Math.round(bom.estimateShare * 100)}% of the total is still estimated (items not yet tied to a real product).`].join('\n')
}

/** Three useful next asks for the composer, from this design's taste and bill. */
export function suggestions(d: Design, r: ResolvedDesign): string[] {
  const bom = computeBom(r)
  const out: string[] = []
  if (d.taste) {
    const s = styleSummary(d)
    out.push(/light/.test(s.learned.join(' ')) ? 'Make it a little warmer' : 'Make it lighter and airier')
    out.push('Make the bedrooms calmer')
  } else {
    out.push('Make the reception floor warmer')
    out.push('Cheaper bedrooms, keep the reception')
  }
  const target = Math.round((bom.total * 0.9) / 100_000) / 10
  out.push(d.budget_egp && bom.total > d.budget_egp ? `Fit it into ${Math.round(d.budget_egp / 100_000) / 10} million` : `Fit it into ${target} million`)
  out.push('What does the electrical work cost?')
  return out
}
