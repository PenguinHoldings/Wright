/**
 * Time-of-day → sun parameters. Deterministic mapping from an hour (0..24) to the same
 * shape the renderer's LIGHTING presets use, so `set_time_of_day` can drive the sun's
 * azimuth/elevation and warmth without a new render path.
 *
 * Model: the sun rises in the east (+X) at ~06:00, is overhead at 12:00, sets in the west
 * (−X) at ~18:00. Light is warm and low near the horizons, neutral and bright at noon.
 * Outside daylight it's a dim, cool, near-horizon "night" so the scene stays legible.
 *
 * Pure and side-effect free — unit-tested; the renderer reads the result behind a null-guard
 * so the default (timeOfDay undefined) path is untouched. The IBL path is HMR-fragile
 * (HANDOFF.md gotcha): verify any visual change with a hard reload, not hot-reload.
 */
export interface SunParams {
  sun: number
  sunColor: string
  sunPos: [number, number, number]
  env: number
  envColor: string
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Interpolate two #rrggbb hex colours. */
function mixHex(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16))
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16))
  const ch = pa.map((v, i) => Math.round(lerp(v, pb[i], t)).toString(16).padStart(2, '0'))
  return `#${ch.join('')}`
}

const SUNRISE = 6
const SUNSET = 18
const MAG = 18 // distance of the sun rig from origin

export function sunForHour(hour: number): SunParams {
  const h = ((hour % 24) + 24) % 24

  // Night: dim, cool, low fill — no hard sun.
  if (h < SUNRISE || h > SUNSET) {
    return { sun: 0.4, sunColor: '#bcd0ff', sunPos: [-8, 4, 6], env: 0.3, envColor: '#2b3650' }
  }

  // Daytime arc: t = 0 at sunrise, 1 at sunset.
  const t = (h - SUNRISE) / (SUNSET - SUNRISE)
  const elevation = Math.sin(t * Math.PI) // 0 at horizons → 1 at noon
  const hx = Math.cos(t * Math.PI) // +1 east → 0 noon → −1 west
  const sunPos: [number, number, number] = [hx * MAG, Math.max(2, elevation * MAG), 8]

  // Warmth: strongest at the horizons (golden), neutral at noon.
  const warmth = 1 - elevation
  const sunColor = mixHex('#fff4e0', '#ffac5e', warmth)
  const envColor = mixHex('#dfeaff', '#ffd9b0', warmth * 0.8)

  return {
    sun: lerp(1.4, 3.4, elevation),
    sunColor,
    sunPos,
    env: lerp(0.4, 0.95, elevation),
    envColor,
  }
}
