/**
 * Can you actually buy it? Every piece in a design is one of three things:
 * - buy: a real product page at a real retailer (IKEA Egypt, Ariika) at a scraped price.
 * - made_to_order: one of our hero pieces, built by the partner workshop at a fixed rate-card price
 *   (data/workshop.json) with a lead time and a deposit.
 * - quote: an estimate — a parametric piece or a made-to-measure one with no workshop rate yet.
 * The bill marks every line, and "Buy this room" groups what can be ordered by where.
 */
import workshopJson from '../../data/workshop.json'
import type { AssetRef, CatalogEntry } from './types'

export type BuyStatus = 'buy' | 'made_to_order' | 'quote'

export interface Buyable {
  status: BuyStatus
  /** Who sells or makes it. */
  seller: string | null
  url: string | null
  sku: string | null
  /** Days from order to delivery (retail stock) or to completion (workshop). */
  leadDays: number | null
  /** Share paid up front (workshop orders). */
  deposit: number
}

interface WorkshopPiece { name: string; price: number; w: number; d: number; leadDays?: number }
/** Things the workshop makes to any size at a per-m² rate (a rug, a framed canvas). */
interface WorkshopSlot { name: string; perM2: number; min: number; leadDays?: number }
export const WORKSHOP = workshopJson as { workshop: string; note: string; leadDays: number; deposit: number; pieces: Record<string, WorkshopPiece>; slots: Record<string, WorkshopSlot> }

/** Retailers we can send an order to, with their usual delivery time in Egypt. */
const RETAILERS: Record<string, { leadDays: number }> = { IKEA: { leadDays: 7 }, Ariika: { leadDays: 21 } }

/**
 * The workshop's fixed price at an ordered size: a hero piece's rate card scaled by footprint, or a
 * per-m² rate for what it makes to any size (rugs, framed canvases — by face area for art).
 */
export function workshopPrice(asset: AssetRef | null | undefined, dims: { w: number; d: number; h?: number }, slot?: string): number | null {
  const p = asset?.kind === 'library' ? WORKSHOP.pieces[asset.id] : undefined
  if (!p) {
    const s = slot ? WORKSHOP.slots[slot] : undefined
    if (!s) return null
    const area = slot === 'wall_art' ? dims.w * (dims.h ?? dims.d) : dims.w * dims.d
    return Math.max(s.min, Math.round((s.perM2 * area) / 500) * 500)
  }
  const k = Math.pow(Math.max(0.05, dims.w * dims.d) / (p.w * p.d), 0.8)
  return Math.round((p.price * k) / 500) * 500
}

export function buyability(e: CatalogEntry): Buyable {
  if (e.id.startsWith('custom.')) {
    const piece = e.asset?.kind === 'library' ? WORKSHOP.pieces[e.asset.id] : undefined
    if (piece) return { status: 'made_to_order', seller: WORKSHOP.workshop, url: null, sku: e.asset!.id, leadDays: piece.leadDays ?? WORKSHOP.leadDays, deposit: WORKSHOP.deposit }
    const made = WORKSHOP.slots[e.category]
    if (made && !e.unbound) return { status: 'made_to_order', seller: WORKSHOP.workshop, url: null, sku: e.category, leadDays: made.leadDays ?? WORKSHOP.leadDays, deposit: WORKSHOP.deposit }
    return { status: 'quote', seller: e.retailer, url: null, sku: null, leadDays: null, deposit: 0 }
  }
  const r = e.retailer ? RETAILERS[e.retailer] : undefined
  if (r && e.url && !e.unbound) return { status: 'buy', seller: e.retailer, url: e.url, sku: e.source?.sku ?? null, leadDays: r.leadDays, deposit: 1 }
  return { status: 'quote', seller: e.retailer, url: e.url, sku: null, leadDays: null, deposit: 0 }
}

export const BUY_LABEL: Record<BuyStatus, string> = { buy: 'Buy now', made_to_order: 'Made to order', quote: 'Quote' }

export interface Order {
  seller: string
  status: Exclude<BuyStatus, 'quote'>
  lines: { description: string; qty: number; total: number; url: string | null; rooms: string[] }[]
  total: number
  /** Paid when ordering: retail in full, the workshop its deposit. */
  dueNow: number
  leadDays: number
}

export interface Checkout {
  orders: Order[]
  /** Furniture still to be quoted (no retailer page and no workshop rate). */
  quotes: { description: string; total: number }[]
  buyable: number
  quoteTotal: number
  dueNow: number
  /** Days until the last piece arrives, when everything orderable is ordered today. */
  readyInDays: number
}

/** "Buy this room": the bill's furniture as orders per seller, plus what's left to quote. */
export function checkout(lines: readonly { description: string; qty: number; total: number; url: string | null; rooms: string[]; retailer: string | null; buy?: BuyStatus; leadDays?: number | null; deposit?: number }[]): Checkout {
  const orders = new Map<string, Order>()
  const quotes: Checkout['quotes'] = []
  for (const l of lines) {
    if (!l.buy) continue
    if (l.buy === 'quote') { quotes.push({ description: l.description, total: l.total }); continue }
    const seller = l.retailer ?? WORKSHOP.workshop
    const o = orders.get(seller) ?? { seller, status: l.buy, lines: [], total: 0, dueNow: 0, leadDays: 0 }
    o.lines.push({ description: l.description, qty: l.qty, total: l.total, url: l.url, rooms: l.rooms })
    o.total += l.total
    o.dueNow += Math.round(l.total * (l.deposit ?? 1))
    o.leadDays = Math.max(o.leadDays, l.leadDays ?? 0)
    orders.set(seller, o)
  }
  const list = [...orders.values()].sort((a, b) => b.total - a.total)
  return {
    orders: list,
    quotes,
    buyable: list.reduce((s, o) => s + o.total, 0),
    quoteTotal: quotes.reduce((s, q) => s + q.total, 0),
    dueNow: list.reduce((s, o) => s + o.dueNow, 0),
    readyInDays: list.reduce((m, o) => Math.max(m, o.leadDays), 0),
  }
}
