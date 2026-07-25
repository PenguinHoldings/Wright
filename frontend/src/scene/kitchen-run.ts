/**
 * Kitchen run geometry — PURE scene-space computation of the fitted kitchenette that
 * decor renders (render3d/decor.tsx) and collision must respect (scene/obstacles.ts).
 * One source of truth so the drawn cabinets and the blocked floor strip never disagree.
 *
 * The run picks the kitchen zone's polygon edge with the longest door-free stretch
 * (matched to a collinear wall so its openings are known), splits base cabinetry around
 * door clearances, and additionally keeps upper cabinets clear of window spans.
 */
import type { OpeningNode, Vec2, WallNode, ZoneNode } from './types'

/** Kitchenette dimensions (metres) + finishes. Shared by decor rendering and obstacles. */
export const KITCHEN = {
  baseH: 0.86, baseD: 0.58, plinthH: 0.1, plinthD: 0.52,
  counterH: 0.04, counterD: 0.63,
  splashH: 0.45, splashD: 0.02,
  upperY0: 1.45, upperY1: 2.15, upperD: 0.34,
  module: 0.6, gap: 0.006,
  face: '#E8E3D9', plinth: '#2F2D2A', stone: '#3B3A37',
} as const

export interface KitchenRun {
  /** Edge origin (scene space). */
  a: Vec2
  /** Unit vector along the edge. */
  u: Vec2
  /** Unit normal into the room. */
  n: Vec2
  rotY: number
  /** Base-cabinet intervals [t0, t1] along the edge (metres from `a`). */
  base: [number, number][]
  /** Upper-cabinet intervals (base minus window spans). */
  upper: [number, number][]
  len: number
  usable: number
}

/** Subtract cut spans from [0, len]; keep only intervals long enough for cabinetry. */
export function cutIntervals(len: number, cuts: [number, number][], minLen = 0.9): [number, number][] {
  let free: [number, number][] = [[0, len]]
  for (const [c0, c1] of cuts) {
    const next: [number, number][] = []
    for (const [f0, f1] of free) {
      if (c1 <= f0 || c0 >= f1) { next.push([f0, f1]); continue }
      if (c0 > f0) next.push([f0, c0])
      if (c1 < f1) next.push([c1, f1])
    }
    free = next
  }
  return free.filter(([a, b]) => b - a >= minLen)
}

/** The kitchen zone's fitted run, or null when no edge has ≥1.2 m of door-free wall. */
export function computeKitchenRun(zone: ZoneNode, walls: WallNode[], openings: OpeningNode[]): KitchenRun | null {
  const xs = zone.polygon.map((p) => p[0]), ys = zone.polygon.map((p) => p[1])
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2

  let best: KitchenRun | null = null
  for (let i = 0; i < zone.polygon.length; i++) {
    const a = zone.polygon[i]
    const b = zone.polygon[(i + 1) % zone.polygon.length]
    const ex = b[0] - a[0], ey = b[1] - a[1]
    const len = Math.hypot(ex, ey)
    if (len < 1.6) continue
    const u: [number, number] = [ex / len, ey / len]
    let n: [number, number] = [-u[1], u[0]]
    if ((cx - a[0]) * n[0] + (cy - a[1]) * n[1] < 0) n = [-n[0], -n[1]]
    // find the wall this edge lies on (collinear + close) to read its openings
    const wall = walls.find((w) => {
      const wx = w.end[0] - w.start[0], wy = w.end[1] - w.start[1]
      const wl = Math.hypot(wx, wy) || 1
      const cross = Math.abs((wx / wl) * u[1] - (wy / wl) * u[0])
      const dist = Math.abs((a[0] - w.start[0]) * (-wy / wl) + (a[1] - w.start[1]) * (wx / wl))
      return cross < 0.05 && dist < 0.3
    })
    const doorCuts: [number, number][] = []
    const windowCuts: [number, number][] = []
    if (wall) {
      const wl = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]) || 1
      for (const o of openings.filter((o) => o.wallId === wall.id)) {
        const px = wall.start[0] + ((wall.end[0] - wall.start[0]) / wl) * o.position * wl
        const py = wall.start[1] + ((wall.end[1] - wall.start[1]) / wl) * o.position * wl
        const t = (px - a[0]) * u[0] + (py - a[1]) * u[1]
        if (o.type === 'door') doorCuts.push([t - o.width / 2 - 0.45, t + o.width / 2 + 0.45])
        else windowCuts.push([t - o.width / 2 - 0.1, t + o.width / 2 + 0.1])
      }
    }
    const base = cutIntervals(len, [[-0.01, 0.06], [len - 0.06, len + 0.01], ...doorCuts])
    const upper = cutIntervals(len, [[-0.01, 0.06], [len - 0.06, len + 0.01], ...doorCuts, ...windowCuts], 0.55)
    const usable = base.reduce((s, [x0, x1]) => s + (x1 - x0), 0)
    if (usable >= 1.2 && (!best || usable > best.usable)) {
      best = { a: [a[0], a[1]], u, n, rotY: Math.atan2(ey, ex), base, upper, len, usable }
    }
  }
  return best
}
