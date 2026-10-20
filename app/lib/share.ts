/**
 * Share links encode the Design itself (a few hundred bytes of choices), so a Design Book can be
 * opened and previewed — including by WhatsApp's link crawler — with no account or database.
 * Persistence with short tokens arrives with accounts (M7).
 */
import { Design } from '@wright/engine'

const toBase64Url = (s: string) =>
  (typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64'))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

const fromBase64Url = (s: string) => {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
  return typeof atob === 'function' ? decodeURIComponent(escape(atob(b64))) : Buffer.from(b64, 'base64').toString('utf8')
}

/** Drop defaults so links stay short. */
function compact(d: Design) {
  const rooms = Object.fromEntries(Object.entries(d.rooms)
    .map(([id, r]) => [id, Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && !(typeof v === 'object' && v && !Object.keys(v).length)))])
    .filter(([, r]) => Object.keys(r as object).length))
  return {
    p: d.plan, l: d.look, g: d.grade, b: d.budget_egp ?? undefined, f: Object.keys(d.finishes).length ? d.finishes : undefined, r: Object.keys(rooms).length ? rooms : undefined,
    // A taste profile travels without its answer history (that stays with the owner).
    t: d.taste ? { ...d.taste, answers: undefined } : undefined,
    c: d.customPlan,
    x: d.custom?.length ? d.custom : undefined,
    d: d.designer || undefined,
    h: d.household ? { ...d.household, members: d.household.members.map((m) => ({ ...m, taste: { ...m.taste, answers: undefined } })) } : undefined,
  }
}

export function encodeDesign(d: Design): string {
  return toBase64Url(JSON.stringify(compact(d)))
}

export function decodeDesign(token: string): Design | null {
  try {
    const c = JSON.parse(fromBase64Url(token)) as { p: string; l: string; g: string; b?: number; f?: object; r?: object; t?: object; h?: object; c?: object; x?: object[]; d?: boolean }
    const parsed = Design.safeParse({ version: 1, plan: c.p, look: c.l, grade: c.g, budget_egp: c.b ?? null, finishes: c.f ?? {}, rooms: c.r ?? {}, ...(c.t ? { taste: c.t } : {}), ...(c.h ? { household: c.h } : {}), ...(c.c ? { customPlan: c.c } : {}), ...(c.x ? { custom: c.x } : {}), ...(c.d ? { designer: true } : {}) })
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** Any small JSON payload as a URL-safe token (partner invites). */
export const encodeJson = (v: unknown) => toBase64Url(JSON.stringify(v))
export function decodeJson<T>(token: string): T | null {
  try { return JSON.parse(fromBase64Url(token)) as T } catch { return null }
}

export const posterFor = (planId: string, lookId: string, room?: string) =>
  `/posters/${planId}__${lookId}${room ? `__${room}` : ''}.jpg`
