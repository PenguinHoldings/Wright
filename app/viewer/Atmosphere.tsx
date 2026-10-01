'use client'

/**
 * Wright's light: an architectural-visualisation rig installed through Pascal's atmosphere hook.
 *
 * - IBL: a procedural interior "studio" (warm floor bounce, pale walls, two daylight softboxes at
 *   the horizon, a ceiling panel), so every surface gets soft, directional fill and glossy floors,
 *   metals and lacquer pick up believable window reflections.
 * - Sun: a warm key low enough to pour through the windows onto the floor (Pascal fits its shadow
 *   frustum to the building); a faint cool fill from the opposite side stands in for sky bounce.
 * - Backdrop: a calm paper ground below the horizon and a pale sky above it, so the dollhouse
 *   reads like a presentation board and windows look out onto daylight.
 */
import { SceneAtmosphere, SceneGroundReplacement, type SceneAtmosphereSource } from '@pascal-app/viewer'
import { useEffect, useMemo } from 'react'
import { Color, DataTexture, EquirectangularReflectionMapping, FloatType, LinearSRGBColorSpace, RGBAFormat, Vector3 } from 'three'
import { mix, smoothstep, texture, vec3 } from 'three/tsl'

const W = 256
const H = 128

type RGB = [number, number, number]
const lerp3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** Linear-space interior environment (equirect, v = 0 at the nadir). */
function buildStudio(strength: number): DataTexture {
  const FLOOR: RGB = [0.3, 0.29, 0.27]
  const WALL: RGB = [0.6, 0.6, 0.6]
  const CEIL: RGB = [0.8, 0.8, 0.8]
  const DAY: RGB = [3.4, 3.55, 3.8]
  const PANEL: RGB = [1.4, 1.4, 1.4]
  const data = new Float32Array(W * H * 4)
  for (let y = 0; y < H; y++) {
    const lat = ((y + 0.5) / H) * 2 - 1 // −1 nadir … +1 zenith
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W
      let c: RGB = lat < 0 ? lerp3(WALL, FLOOR, smooth(-0.05, -0.35, lat)) : lerp3(WALL, CEIL, smooth(0.25, 0.6, lat))
      // Two tall daylight openings facing each other across the room.
      for (const centre of [0.18, 0.62]) {
        const du = Math.min(Math.abs(u - centre), 1 - Math.abs(u - centre))
        const k = smooth(0.09, 0.06, du) * smooth(-0.12, -0.04, lat) * smooth(0.5, 0.4, lat)
        c = lerp3(c, DAY, k)
      }
      // A soft ceiling panel overhead.
      c = lerp3(c, PANEL, smooth(0.78, 0.92, lat))
      const i = (y * W + x) * 4
      data[i] = c[0] * strength
      data[i + 1] = c[1] * strength
      data[i + 2] = c[2] * strength
      data[i + 3] = 1
    }
  }
  const tex = new DataTexture(data, W, H, RGBAFormat, FloatType)
  tex.mapping = EquirectangularReflectionMapping
  tex.colorSpace = LinearSRGBColorSpace
  tex.needsUpdate = true
  return tex
}

export interface LightRig {
  env: number
  sun: number
  sunColor: string
  sunElevation: number
  sunAzimuth: number
  fill: number
  hemi: number
  ambient: number
  exposure: number
}

export const ROOM_RIG: LightRig = { env: 0.55, sun: 3.2, sunColor: '#fff4e8', sunElevation: 0.62, sunAzimuth: 2.4, fill: 0.25, hemi: 0.18, ambient: 0.04, exposure: 0.95 }
/**
 * Stills: a late-morning sun low enough to lay long patches across the floor, a warmer key, a
 * little more sky bounce and a touch more exposure — the light interior photographers wait for.
 */
export const PHOTO_RIG: LightRig = { env: 0.7, sun: 3.8, sunColor: '#ffe8cf', sunElevation: 0.48, sunAzimuth: 2.4, fill: 0.3, hemi: 0.16, ambient: 0.03, exposure: 1.02 }
/** Evening stills: the sun almost down and warm, little sky — the room lit by its own lamps. */
export const EVENING_RIG: LightRig = { env: 0.14, sun: 0.5, sunColor: '#ff9f6a', sunElevation: 0.1, sunAzimuth: 2.4, fill: 0.08, hemi: 0.04, ambient: 0.015, exposure: 1.35 }
export const OVERVIEW_RIG: LightRig = { env: 0.7, sun: 3.4, sunColor: '#fffaf2', sunElevation: 0.95, sunAzimuth: 2.4, fill: 0.35, hemi: 0.3, ambient: 0.06, exposure: 1 }

const dirFrom = (elevation: number, azimuth: number) =>
  new Vector3(Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.sin(azimuth)).normalize()

export default function Atmosphere({ rig }: { rig: LightRig }) {
  // The strength is baked in: the environment must stay a plain texture node so three PMREMs it.
  const studio = useMemo(() => buildStudio(rig.env), [rig.env])
  useEffect(() => () => studio.dispose(), [studio])

  const source = useMemo<SceneAtmosphereSource>(() => {
    // Backdrop: paper below the horizon, pale sky above (linear radiance, before tone mapping).
    const paper = vec3(1.25, 1.24, 1.22)
    const horizon = vec3(1.3, 1.28, 1.24)
    const sky = vec3(0.7, 0.85, 1.1)
    const backdrop = (d: ReturnType<typeof vec3>) => {
      const y = d.y
      const up = mix(horizon, sky, smoothstep(0.02, 0.5, y))
      return mix(paper, up, smoothstep(-0.03, 0.03, y))
    }
    return {
      skyRadiance: backdrop as SceneAtmosphereSource['skyRadiance'],
      reflectionRadiance: backdrop as SceneAtmosphereSource['reflectionRadiance'],
      fogRadiance: backdrop as SceneAtmosphereSource['fogRadiance'],
      environmentNode: texture(studio) as unknown as SceneAtmosphereSource['environmentNode'],
      sunDirection: dirFrom(rig.sunElevation, rig.sunAzimuth),
      sunColor: new Color(rig.sunColor),
      sunIntensity: rig.sun,
      moonDirection: dirFrom(0.5, rig.sunAzimuth + Math.PI),
      moonColor: new Color('#dfe8ff'),
      moonIntensity: rig.fill,
      skyColor: new Color('#f2f3f5'),
      groundColor: new Color('#8c867e'),
      hemisphereIntensity: rig.hemi,
      ambientIntensity: rig.ambient,
      exposure: rig.exposure,
      fogStart: 1e5,
      fogEnd: 2e5,
    }
  }, [studio, rig])

  // No horizon disc: its lit, vignetted ground reads as a grey void around the model. The unit
  // sits on its own site plate against the paper backdrop; room views have their own ground.
  return (
    <>
      <SceneAtmosphere source={source} />
      <SceneGroundReplacement />
    </>
  )
}
