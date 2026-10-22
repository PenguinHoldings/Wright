/**
 * References (docs/archive/designer-agent.md §References): real, curated rooms decomposed into recipes, the
 * way a designer works from a precedent board. A reference is what the photograph IS, not how it
 * looks: its palette in proportions, its surfaces, its pieces (catalogue words or made-to-measure
 * specs) and their relations in spatial words, and its styling. Written in spatial words so it
 * translates into any room of the right kind; the agent then adapts it. Live in data/references/.
 */
import { z } from 'zod'
import refsJson from '../../../data/references/index.json'
import { RoomType, type Surface } from '../types'
import { surfacesFor } from '../resolve'
import { scoreTags, vetoed, type Profile } from '../taste/profile'
import { colourTags, mergeTags, wordTags } from '../taste/tagger'
import type { Tags } from '../taste/vocabulary'
import { KitStep } from './kit'
import { laySteps, rankFinishes, run, STYLE_KINDS, type Session } from './tools'

export const Reference = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  title: z.string(),
  /** The photograph, served by the app. */
  image: z.string(),
  /** Where it came from: a designer and project, or a study we generated to stand for one. */
  source: z.string(),
  room: RoomType,
  /** The colours by how much of the view they take (shares sum to about 1). */
  palette: z.array(z.object({ name: z.string(), hex: z.string(), share: z.number() })),
  /** What makes it work, in a designer's words — the agent keeps these when it adapts. */
  moves: z.array(z.string()),
  surfaces: z.object({ floor: z.string().optional(), walls: z.string().optional(), ceiling: z.string().optional() }).default({}),
  /** The walls' paint colour when it isn't the finish's own (sage over mouldings). */
  paint: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  steps: z.array(KitStep),
  styling: z.array(z.object({ kind: z.enum(STYLE_KINDS), corner: z.enum(['NE', 'NW', 'SE', 'SW']).optional(), over: z.string().optional(), h: z.number().optional() })).default([]),
  /** Its soft goods: the sofa's cushions left to right, the curtain fabric. */
  soft: z.object({ cushions: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(6).optional(), curtain: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }).default({}),
  /** Smallest room it translates into (long and short side, metres). */
  when: z.object({ minLong: z.number().default(0), minShort: z.number().default(0) }).default({ minLong: 0, minShort: 0 }),
})
export type Reference = z.infer<typeof Reference>

export const REFERENCES: readonly Reference[] = z.array(Reference).parse(refsJson)
export const reference = (id: string) => { const r = REFERENCES.find((x) => x.id === id); if (!r) throw new Error(`Unknown reference ${id}. References: ${REFERENCES.map((x) => x.id).join(', ')}`); return r }

/** References that fit a room: its type, and big enough for the composition. */
export function referencesFor(type: string, room: { w: number; h: number }): Reference[] {
  const long = Math.max(room.w, room.h), short = Math.min(room.w, room.h)
  return REFERENCES.filter((r) => r.room === type && long >= r.when.minLong && short >= r.when.minShort)
}

/** What a reference is, as taste tags: its words (moves, materials, pieces) and its main colours. */
export function referenceTags(ref: Reference): Tags {
  // What it's made of — pieces and surfaces; the moves' prose names contrasts and negatives.
  const words = [...Object.values(ref.surfaces), ...ref.steps.map((s) => `${s.query ?? ''} ${s.custom?.name ?? ''} ${s.custom?.material ?? ''}`)].join(' ')
  const main = [...ref.palette].sort((a, b) => b.share - a.share).slice(0, 3).map((c) => colourTags(c.hex, 'parsed'))
  return mergeTags(wordTags(words), ...main)
}

/**
 * Match: the references that fit this room, best first for this client — scored on the same taste
 * dimensions as every product. A piece that breaks a veto costs the reference (the agent swaps
 * it: clashes names them), rather than ruling out a whole room over one rattan stool.
 */
export function matchReferences(p: Profile, type: string, room: { w: number; h: number }): { ref: Reference; score: number; clashes: string[] }[] {
  return referencesFor(type, room)
    .map((ref) => {
      const clashes = p.vetoes.length ? ref.steps.filter((s) => vetoed(p, wordTags(`${s.query ?? ''} ${s.custom?.name ?? ''} ${s.custom?.material ?? ''}`))).map((s) => s.id) : []
      return { ref, clashes, score: Math.round((scoreTags(p, referenceTags(ref)) - 0.5 * clashes.length) * 100) / 100 }
    })
    .sort((a, b) => b.score - a.score)
}

/** Translate: lay the reference into the room — surfaces, pieces, styling — as a first draft. No model. */
export function draftFromReference(s: Session, ref: Reference): string[] {
  const log = [`${ref.title} (${ref.source})`]
  for (const [surface, query] of Object.entries(ref.surfaces) as [Surface, string][]) {
    if (!surfacesFor(s.world.room.type).includes(surface)) continue
    const top = rankFinishes(s, surface, query)[0]
    if (top) { s.finishes[surface] = top.id; log.push(`finish ${surface}: ${top.name}`) }
  }
  log.push(...laySteps(s, ref.steps))
  s.soft = { ...ref.soft }
  s.paint = ref.paint
  for (const st of ref.styling) log.push(run(s, { tool: 'style', kind: st.kind, corner: st.corner, over: st.over, h: st.h } as never).split('\n')[0]!)
  return log
}

/** The reference for the agent's brief: what to keep while adapting it to this client and room. */
export function referenceBrief(ref: Reference, clashes: string[] = []): string {
  return [
    `You are recreating a reference room: "${ref.title}". It has been laid in as your first draft.`,
    `Keep what makes it work: ${ref.moves.join('; ')}.`,
    `Its palette, by share of the view: ${ref.palette.map((p) => `${p.name} ${p.hex} ${Math.round(p.share * 100)}%`).join(', ')}. Don't add colours it doesn't have.`,
    ...(clashes.length ? [`These pieces break the client's "never" — replace each with one in the same role and spirit: ${clashes.join(', ')}.`] : []),
    'Adapt it to this room and client — fix anything that doesn\'t fit — but don\'t redesign it. Fewer changes is better.',
  ].join('\n')
}
