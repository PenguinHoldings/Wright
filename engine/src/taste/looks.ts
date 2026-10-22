/**
 * Looks become profiles (docs/archive/taste-design.md §2): each look's profile is what its own vetted
 * options imply — the tags of every finish and piece it offers, at every grade — sharpened
 * against the other looks, so what makes a look itself counts most. Looks are starting points
 * and names for regions of taste, not the only destinations.
 */
import { LOOKS } from '../data'
import type { Look } from '../types'
import { tagsOf } from './pool'
import { profileFromTags, profileSimilarity, type Profile } from './profile'
import { clamp1, type Scale, type SetDim, type MultiDim } from './vocabulary'

/** What a look's options imply, before sharpening. */
function rawProfile(look: Look): Profile {
  const groups = [...Object.values(look.finishes), ...Object.values(look.furniture)]
  const ids = groups.flatMap((g) => [...g.lux, ...g.super_lux, ...g.ultra_super_lux])
  // The first option per slot/grade is the look's default: it counts double.
  const first = new Set(groups.flatMap((g) => [g.lux[0], g.super_lux[0], g.ultra_super_lux[0]]))
  return profileFromTags(ids.map((id) => ({ tags: tagsOf(id), weight: first.has(id) ? 2 : 1 })))
}

/**
 * Sharpening, tuned by scripts/tune-looks.ts so each look compiles back to its own designs:
 * `sharpen` exaggerates a look's difference from the average look; `focus` turns that
 * difference into confidence.
 */
export const LOOK_TUNING = { sharpen: 1.2, focus: 0 }

let profiles: Map<string, Profile> | null = null

function build(): Map<string, Profile> {
  const raws = LOOKS.map((l) => [l.id, rawProfile(l)] as const)
  const mean = <T>(get: (p: Profile) => T | undefined, f: (xs: T[]) => number) => f(raws.map(([, p]) => get(p)).filter((x): x is T => x !== undefined))
  const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length)
  const r2 = (n: number) => Math.round(n * 100) / 100
  const out = new Map<string, Profile>()
  for (const [id, raw] of raws) {
    const p: Profile = { ...raw, scales: {}, sets: {}, multi: {} }
    for (const [dim, [mu, spread]] of Object.entries(raw.scales) as [Scale, [number, number]][]) {
      const m = mean((q) => q.scales[dim]?.[0], avg)
      const d = mu - m
      // Distinctive dimensions become more confident; shared ones stay loose.
      p.scales[dim] = [r2(clamp1(mu + LOOK_TUNING.sharpen * d)), r2(Math.max(0.1, Math.min(1, spread - Math.abs(d) * LOOK_TUNING.focus)))]
    }
    for (const kind of ['sets', 'multi'] as const) {
      for (const [dim, weights] of Object.entries(raw[kind]) as [SetDim | MultiDim, Record<string, number>][]) {
        const sharpened = Object.fromEntries(Object.entries(weights).map(([v, w]) => {
          const m = mean((q) => (q[kind] as Record<string, Record<string, number> | undefined>)[dim]?.[v], avg)
          return [v, r2(clamp1(w + LOOK_TUNING.sharpen * (w - m)))]
        }))
        ;(p[kind] as Record<string, Record<string, number>>)[dim] = sharpened
      }
    }
    out.set(id, p)
  }
  return out
}

/** Forget built look profiles (after changing LOOK_TUNING). */
export function resetLookProfiles() { profiles = null }

export function lookProfile(look: Look): Profile {
  profiles ??= build()
  return profiles.get(look.id) ?? rawProfile(look)
}

/** The look a profile sits closest to — its name, render style and fallback palette. */
export function nearestLook(p: Profile): Look {
  return [...LOOKS].sort((a, b) => profileSimilarity(p, lookProfile(b)) - profileSimilarity(p, lookProfile(a)) || a.id.localeCompare(b.id))[0]!
}
