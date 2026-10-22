/**
 * The intake (docs/archive/taste-intake.md): the designer interview, the swipe deck and the pairs all
 * become evidence; this turns evidence into a profile, plain-words traits, reasons, and the
 * input the designer model writes the brief from.
 */
import type { Brief } from './brief'
import { DECK, DECK_TOKENS, deckCard, parseToken } from './deck'
import { fit, learned, type Evidence } from './evidence'
import { emptyProfile, LIFESTYLE_LABEL, Profile, VETOES } from './profile'
import { SCALES, type Scale, type SetDim } from './vocabulary'

/** A profile fitted from evidence; vetoes, heroes, lifestyle and brief carry over from `base`. */
export function profileFromEvidence(evidence: Evidence[], base: Partial<Profile> = {}): Profile {
  const l = learned(fit(evidence))
  return Profile.parse({ ...emptyProfile(), ...base, scales: l.scales, sets: l.sets, multi: l.multi, evidence })
}

// ─── Plain words ───────────────────────────────────────────────────────────

const SET_WORDS: Partial<Record<SetDim, (v: string) => string>> = {
  neutral: (v) => `${v} tones`, accent: (v) => (v === 'none' ? 'no accent colour' : `${v} accents`),
  wood_tone: (v) => (v === 'none' ? 'no wood' : `${v} wood`), stone: (v) => (v === 'none' ? 'no stone' : v === 'dark' ? 'dark stone' : v),
  metal: (v) => v, floor: (v) => (v === 'stone' ? 'stone-look floors' : `${v} floors`),
  ceiling: (v) => (v === 'flat' ? 'flat ceilings' : v === 'cove' ? 'cove lighting' : `${v} ceilings`),
  walls: (v) => (v === 'paint' ? 'painted walls' : v), doors: (v) => `${v} doors`,
}

/** "lightness:+" → "light, airy"; "wood_tone:pale" → "pale wood". */
export function tokenLabel(token: string): string {
  const p = parseToken(token)
  if (!p) return token
  if (p.kind === 'scale') return SCALES[p.dim][p.sign > 0 ? 1 : 0]
  if (p.kind === 'multi') return p.value === 'boucle' ? 'bouclé' : p.value
  return SET_WORDS[p.dim]?.(p.value) ?? p.value
}

export interface Trait { token: string; label: string; strength: number }

/** What Wright is fairly sure of: loves and avoids, strongest first. */
export function traits(p: Profile, n = 6): { loves: Trait[]; avoids: Trait[] } {
  const all: Trait[] = []
  for (const [dim, [mu, spread]] of Object.entries(p.scales) as [Scale, [number, number]][]) {
    const s = Math.abs(mu) * (1 - spread)
    if (Math.abs(mu) > 0.35 && spread < 0.6) all.push({ token: `${dim}:${mu > 0 ? '+' : '-'}`, label: SCALES[dim][mu > 0 ? 1 : 0], strength: s })
  }
  for (const kind of ['sets', 'multi'] as const) {
    for (const [dim, ws] of Object.entries(p[kind]) as [string, Record<string, number>][]) {
      for (const [v, w] of Object.entries(ws)) if (Math.abs(w) > 0.4) all.push({ token: `${dim}:${v}`, label: tokenLabel(`${dim}:${v}`), strength: w })
    }
  }
  // A scale's pole is a love ("light, airy"); a set value with negative weight is an avoid ("grey tones").
  const loves = all.filter((t) => t.strength > 0).sort((a, b) => b.strength - a.strength).slice(0, n)
  const avoids = all.filter((t) => t.strength < 0).sort((a, b) => a.strength - b.strength).slice(0, n).map((t) => ({ ...t, strength: -t.strength }))
  return { loves, avoids }
}

/**
 * Why Wright believes something, traced to what they did: their own words first, then details
 * they loved, then rooms they kept. Short and quotable ("You said: …").
 */
export function whyToken(evidence: Evidence[], token: string, n = 2): string[] {
  const p = parseToken(token)
  if (!p) return []
  const out: string[] = []
  for (const e of evidence) if (e.kind === 'said' && e.token === token) out.push(`You said: “${e.quote}”`)
  for (const e of evidence) {
    if (e.kind !== 'swipe') continue
    const c = deckCard(e.card)
    for (const k of e.loved ?? []) { const el = c?.elements[k]; if (el?.tokens.includes(token)) out.push(`You loved the ${el.label}`) }
  }
  for (const e of evidence) {
    if (e.kind !== 'swipe' || e.verdict === 'pass') continue
    const c = deckCard(e.card)
    if (!c) continue
    const hit = p.kind === 'scale' ? (c.scales[p.dim] ?? 0) * p.sign > 0.5 : p.kind === 'set' ? c.sets[p.dim] === p.value : c.textiles.includes(p.value)
    if (hit) out.push(`You kept the ${c.genre} ${c.room === 'detail' ? 'detail' : c.room}`)
  }
  return [...new Set(out)].slice(0, n)
}

// ─── The brief ─────────────────────────────────────────────────────────────

/** What the designer model writes the brief from: the evidence in plain words, no numbers. */
export function briefInput(p: Profile, lifestyle: string[] = []): string {
  const ev = p.evidence ?? []
  const said = ev.filter((e) => e.kind === 'said').map((e) => `- ${e.sign > 0 ? 'wants' : 'avoids'} ${tokenLabel(e.token)} — “${e.quote}”`)
  const kept: string[] = []
  const passed: string[] = []
  const loved: string[] = []
  const disliked: string[] = []
  for (const e of ev) {
    if (e.kind !== 'swipe') continue
    const c = deckCard(e.card)
    if (!c) continue
    ;(e.verdict === 'pass' ? passed : kept).push(`${e.verdict === 'love' ? '♥ ' : ''}${c.genre} ${c.room} (${c.line})`)
    for (const k of e.loved ?? []) if (c.elements[k]) loved.push(c.elements[k]!.label)
    for (const k of e.disliked ?? []) if (c.elements[k]) disliked.push(c.elements[k]!.label)
  }
  const t = traits(p, 8)
  const b = p.brief
  return [
    `What the model has learned (strongest first): loves ${t.loves.map((x) => x.label).join(', ') || '—'}; avoids ${t.avoids.map((x) => x.label).join(', ') || '—'}.`,
    p.vetoes.length ? `Never: ${p.vetoes.map((v) => VETOES[v]?.label ?? v).join(', ')}.` : '',
    lifestyle.length ? `How they live: ${lifestyle.join(', ')}.` : '',
    said.length ? `In the interview:\n${said.join('\n')}` : '',
    b?.anchors.length ? `Places they described: ${b.anchors.join('; ')}.` : '',
    b?.keep.length ? `Keeping: ${b.keep.join('; ')}.` : '',
    Object.keys(b?.rooms ?? {}).length ? `Room wishes: ${Object.entries(b!.rooms).map(([r, s]) => `${r} — ${s}`).join('; ')}.` : '',
    kept.length ? `Photos they kept:\n${kept.map((x) => `- ${x}`).join('\n')}` : '',
    passed.length ? `Photos they passed on:\n${passed.map((x) => `- ${x}`).join('\n')}` : '',
    loved.length ? `Details they loved: ${loved.join('; ')}.` : '',
    disliked.length ? `Details they disliked: ${disliked.join('; ')}.` : '',
  ].filter(Boolean).join('\n')
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The brief without a model: honest, plain, built from traits. */
export function templateBrief(p: Profile, genre: string): Brief {
  const t = traits(p, 5)
  const loves = t.loves.map((x) => x.label)
  const avoids = t.avoids.map((x) => x.label)
  const light = (p.scales.lightness?.[0] ?? 0.3) > 0.2
  const story = [
    loves.length ? `You're drawn to ${list(loves.slice(0, 3))}.` : 'Your taste is open — we will learn more as you go.',
    avoids.length ? `You'd rather not live with ${list(avoids.slice(0, 3))}, so none of it goes in.` : '',
    light ? 'The home stays bright and easy, with the reception a step more considered for guests.' : 'The home leans deep and enveloping, lit in pools rather than flooded.',
    'Every choice below says why it was made; change anything and I will keep the rest in step.',
  ].filter(Boolean).join(' ')
  return {
    headline: loves.length ? cap(list(loves.slice(0, 2))) : 'Your home, your way',
    story, genre, rooms: p.brief?.rooms ?? {}, tensions: [], anchors: p.brief?.anchors ?? [], keep: p.brief?.keep ?? [], by: 'template',
  }
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

export const DECK_SIZE = DECK.length

/** The vocabulary the interview model may use (engine/scripts/taste-vocab.ts writes it for the API). */
export function tasteVocab() {
  return {
    tokens: Object.fromEntries(DECK_TOKENS.map((t) => [t, tokenLabel(t)])),
    vetoes: Object.fromEntries(Object.entries(VETOES).map(([id, v]) => [id, v.label])),
    lifestyle: LIFESTYLE_LABEL,
    /** Photos the designer may show mid-conversation ("which of these doors?"). */
    deck: DECK.map((c) => ({ id: c.id, room: c.room, genre: c.genre, line: c.line })),
  }
}
