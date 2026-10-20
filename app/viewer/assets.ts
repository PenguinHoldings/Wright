/**
 * Real product models arrive after the apartment does. Each model is fetched once, in the
 * background; until it is here (and if it never comes — a cold API, the model host down) the piece
 * stands as its procedural recipe, so the apartment is on screen as soon as its shell is built and
 * Pascal never draws a red placeholder. The fetch also fills the HTTP cache the model loader reads.
 */
import type { SceneItem, SceneModel } from '@wright/engine'
import { useEffect, useSyncExternalStore } from 'react'
import { assetUrl } from './to-pascal'

type Asset = NonNullable<SceneItem['asset']>
const key = (a: Asset) => `${a.kind}:${a.id}`

/** Here (ok) or failed, and when (ms since the page opened); absent: still on its way. */
const settled = new Map<string, { ok: boolean; at: number }>()
const asked = new Set<string>()
const listeners = new Set<() => void>()
let version = 0
let timer: ReturnType<typeof setTimeout> | null = null

/** Models land in bursts: tell the scene a few at a time, not once per file. */
function announce() {
  timer ??= setTimeout(() => { timer = null; version++; listeners.forEach((fn) => fn()) }, 200)
}

/**
 * A sleeping free-tier API answers 429/5xx while it wakes (~30–60 s): retry with backoff before
 * giving up, so the first visitor after a quiet spell still gets the real models.
 */
async function fetchWithRetry(url: string, delays = [3000, 8000, 20000, 30000]): Promise<boolean> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url)
      if (r.ok) {
        await r.arrayBuffer() // the whole file, so the loader's request is answered from the cache
        return true
      }
      if (r.status === 404 || i >= delays.length) return false
    } catch {
      if (i >= delays.length) return false
    }
    await new Promise((res) => setTimeout(res, delays[i]))
  }
}

const assetsOf = (model: SceneModel): Asset[] =>
  [...new Map([...model.items, ...(model.decor ?? [])].filter((i) => i.asset).map((i) => [key(i.asset!), i.asset!])).values()]

/**
 * Downloads wait their turn. While the shell is still being built most of the connection belongs
 * to what the shell needs (its scripts and textures), so only a couple of models come at a time;
 * once it stands, as many as the browser allows.
 */
const queue: Asset[] = []
let flying = 0
let lanes = 2

function pump() {
  while (flying < lanes && queue.length) {
    const a = queue.shift()!
    const k = key(a)
    flying++
    void fetchWithRetry(assetUrl(a)).then((ok) => { settled.set(k, { ok, at: performance.now() }); flying--; announce(); pump() })
  }
}

/** Start fetching a model's assets now (the stage does this itself; the step before it may do it early). */
export function prefetchAssets(model: SceneModel) { request(model) }

function request(model: SceneModel) {
  for (const a of assetsOf(model)) {
    const k = key(a)
    if (asked.has(k)) continue
    asked.add(k)
    queue.push(a)
  }
  pump()
}

// What every model needs before it can be read: fetched while the shell builds, not when the first model lands.
const DECODERS = ['https://www.gstatic.com/draco/versioned/decoders/1.5.5/draco_wasm_wrapper.js', 'https://www.gstatic.com/draco/versioned/decoders/1.5.5/draco_decoder.wasm']
let decodersAsked = false
export function warmDecoders() {
  if (decodersAsked) return
  decodersAsked = true
  for (const url of DECODERS) void fetch(url).then((r) => r.arrayBuffer()).catch(() => { /* the loader asks again itself */ })
}

/**
 * Fetch a model's assets; the returned number changes whenever more of them have settled.
 * `shellBuilt` opens the connection fully to them.
 */
export function useAssets(model: SceneModel, shellBuilt: boolean): number {
  useEffect(() => {
    lanes = shellBuilt ? 6 : 2
    if (assetsOf(model).length) warmDecoders()
    request(model)
  }, [model, shellBuilt])
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn) } }, () => version, () => 0)
}

/** How many of the model's real models have settled (arrived or failed), of how many. */
export function assetProgress(model: SceneModel): { done: number; total: number } {
  const all = assetsOf(model)
  return { done: all.filter((a) => settled.has(key(a))).length, total: all.length }
}

/** True while any of the model's assets is still on its way (or landed after `before`, and so isn't in the scene yet). */
export function assetsPending(model: SceneModel, before = Infinity): boolean {
  return assetsOf(model).some((a) => { const s = settled.get(key(a)); return !s || s.at > before })
}

/** The model with the assets that failed to load replaced by their procedural recipe (the rest load in place). */
export function withoutFailed(model: SceneModel): SceneModel {
  const failed = (a: Asset | null | undefined) => !!a && settled.get(key(a))?.ok === false
  if (!assetsOf(model).some(failed)) return model
  return {
    ...model,
    items: model.items.map((i) => (failed(i.asset) ? { ...i, asset: null } : i)),
    decor: (model.decor ?? [])
      .filter((d) => { const it = d.forItem ? model.items.find((i) => i.id === d.forItem) : null; return !failed(it?.asset) })
      .map((d) => (failed(d.asset) ? { ...d, asset: undefined } : d)),
  }
}

/**
 * The model with every asset that isn't here (yet, or at all) replaced by its procedural recipe.
 * `before` leaves out the ones that landed after that moment: while the shell is being built only
 * what the browser already held goes in — a build that keeps being added to never finishes.
 */
export function withArrived(model: SceneModel, before = Infinity): SceneModel {
  const here = (a: Asset | null | undefined) => { const s = a ? settled.get(key(a)) : undefined; return !!s?.ok && s.at <= before }
  if (assetsOf(model).every(here)) return model
  return {
    ...model,
    items: model.items.map((i) => (i.asset && !here(i.asset) ? { ...i, asset: null } : i)),
    // A frame standing as its recipe brings its own bedding: drop the layer made for the frame.
    decor: (model.decor ?? [])
      .filter((d) => { const it = d.forItem ? model.items.find((i) => i.id === d.forItem) : null; return !(it?.asset && !here(it.asset)) })
      .map((d) => (d.asset && !here(d.asset) ? { ...d, asset: undefined } : d)),
  }
}
