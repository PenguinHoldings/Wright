'use client'

/**
 * Render quality: which post-processing a device gets, and the renderer settings that make the
 * 3D read as architectural visualisation rather than a game (accurate tone mapping, sharper soft
 * shadows, screen-space AO with a little colour bleed).
 */
import { SSGI_PARAMS } from '@pascal-app/viewer'
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { NeutralToneMapping, type DirectionalLight, type Object3D } from 'three'

export type Quality = 'high' | 'medium' | 'low'

/**
 * high: desktop GPUs; medium: phones and tablets (AO, no bleed, cheaper sampling);
 * low: no WebGPU or a software adapter (SwiftShader in tests and headless capture) — no post FX.
 */
export async function detectQuality(): Promise<Quality> {
  if (typeof navigator === 'undefined' || !('gpu' in navigator)) return 'low'
  try {
    const gpu = (navigator as unknown as { gpu: { requestAdapter: () => Promise<{ isFallbackAdapter?: boolean; info?: { architecture?: string; vendor?: string } } | null> } }).gpu
    const adapter = await gpu.requestAdapter()
    if (!adapter || adapter.isFallbackAdapter) return 'low'
    const info = `${adapter.info?.vendor ?? ''} ${adapter.info?.architecture ?? ''}`.toLowerCase()
    if (/swiftshader|llvmpipe|software/.test(info)) return 'low'
  } catch {
    return 'low'
  }
  return window.matchMedia('(pointer: coarse)').matches ? 'medium' : 'high'
}

/** detectQuality, asked once per page. */
let detected: Promise<Quality> | null = null
export const quality = () => (detected ??= detectQuality())

/**
 * Tune Pascal's SSGI before its pipeline is built (it reads these once, at build time). `photo` is
 * for stills, where a frame can take as long as it needs: more GI slices and steps over a wider
 * radius, so light bounces off the floor onto the sofa and corners darken as they really do.
 */
export function applySsgi(q: Quality, photo = false) {
  if (photo) {
    Object.assign(SSGI_PARAMS, { sliceCount: 3, stepCount: 12, radius: 2.2, expFactor: 1.6, thickness: 0.8, aoIntensity: 1.25, giIntensity: 0.8, backfaceLighting: 0.25 })
    return
  }
  Object.assign(SSGI_PARAMS, q === 'high'
    ? { sliceCount: 2, stepCount: 8, radius: 1.4, expFactor: 1.6, thickness: 0.6, aoIntensity: 1.35, giIntensity: 0.35, backfaceLighting: 0.3 }
    : { sliceCount: 1, stepCount: 5, radius: 1.2, expFactor: 1.5, thickness: 0.5, aoIntensity: 1.3, giIntensity: 0, backfaceLighting: 0.3 })
}

const applyNeutralToneMapping = (renderer: { toneMapping: number }) => { renderer.toneMapping = NeutralToneMapping }

/**
 * Renderer settings Pascal leaves at defaults: Khronos PBR Neutral tone mapping (true-to-swatch
 * colour — ACES pushes warm finishes orange), and a finer, softer shadow map on the sun.
 */
export function RenderSettings({ quality, photo = false }: { quality: Quality; photo?: boolean }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    applyNeutralToneMapping(gl)
    invalidate()
  }, [gl, invalidate])
  useEffect(() => {
    // Software rendering (tests, headless capture) keeps Pascal's 1024 map: every texel is CPU time.
    if (quality === 'low') return
    // A still gets an 8K shadow map with a wide soft edge: sun patches with penumbras, not jaggies.
    const size = photo ? 8192 : quality === 'high' ? 4096 : 2048
    let done = false
    const tune = () => {
      scene.traverse((o: Object3D) => {
        const l = o as DirectionalLight
        if (!l.isDirectionalLight || !l.castShadow || l.shadow.mapSize.x === size) return
        l.shadow.mapSize.set(size, size)
        l.shadow.radius = photo ? 5 : quality === 'high' ? 3 : 2
        l.shadow.map?.dispose()
        l.shadow.map = null as never
        done = true
      })
      if (done) invalidate()
    }
    tune()
    const t = setInterval(() => { if (!done) tune() }, 500)
    return () => clearInterval(t)
  }, [scene, quality, photo, invalidate])
  return null
}
