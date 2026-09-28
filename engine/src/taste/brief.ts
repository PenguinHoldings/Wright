/**
 * The design brief: what a good interior designer writes after the first meeting — who these
 * people are, how the home should feel, room by room, where their tastes pull against each other
 * and how the design will resolve it, and what already stays. Written by the designer model from
 * the evidence (never products or prices), or by a template when no model is configured.
 */
import { z } from 'zod'

export const Brief = z.object({
  /** One line: "Sun-washed calm, with one room that surprises". */
  headline: z.string().max(90),
  /** The designer's letter: 3–5 sentences in plain words, addressed to them. */
  story: z.string().max(1000),
  /** The nearest genre, as a designer would say it ("Warm minimal, leaning Japandi"). */
  genre: z.string().max(60),
  /** Room type → how it should feel ("master": "a hotel suite you never want to leave"). */
  rooms: z.record(z.string(), z.string().max(180)).default({}),
  /** Pulls in two directions, and how the design resolves each. */
  tensions: z.array(z.object({ between: z.string().max(120), resolve: z.string().max(220) })).max(3).default([]),
  /** Places and memories they described ("teta's flat in Zamalek", "the Four Seasons at Sharm"). */
  anchors: z.array(z.string().max(120)).max(5).default([]),
  /** Things they own that come with them. */
  keep: z.array(z.string().max(120)).max(6).default([]),
  by: z.enum(['designer', 'template']),
})
export type Brief = z.infer<typeof Brief>
