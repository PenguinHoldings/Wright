/**
 * Bill — the one place the project's running total is computed. Subscribes to the live
 * scene (W4.3): any item/material change reprices finishes (measured quantities) and
 * furniture (best buyable match per placed item), so the Shop button can carry an ambient
 * total and the drawer/spec-sheet totals can never disagree with it.
 */
import { useEffect, useMemo, useState } from 'react'
import { create } from 'zustand'
import { useScene } from '../scene/store'
import { getAsset } from '../scene/asset-catalog'
import type { ItemNode } from '../scene/types'
import { fetchSources, type ProductMatch } from './client'
import { finishLines } from './quantities'
import { loadFinishes, finishesReady, priceLine, linesTotal, parsePrice, type PricedLine } from './finishes'
import { useShopDrawer } from './shop-drawer-store'

/** Best buyable match per asset key — curated SKU first, else top search hit. Fetched once
 *  per session per key (fetchSources memoizes in localStorage underneath), held in a store
 *  so every subscriber (button, drawer, spec sheet) sees the same rows. */
interface MatchState {
  /** assetKey → best match; null = fetched, nothing found. Absent key = not fetched yet. */
  best: Record<string, ProductMatch | null>
  pending: Record<string, boolean>
  ensure: (assetKey: string) => void
}

export const useBestMatches = create<MatchState>((set, get) => ({
  best: {},
  pending: {},
  ensure: (key) => {
    const s = get()
    if (key in s.best || s.pending[key]) return
    set((st) => ({ pending: { ...st.pending, [key]: true } }))
    fetchSources({ kind: 'item', assetKey: key }).then((r) => {
      const best = r.exact[0] ?? r.similar[0] ?? null
      set((st) => ({ best: { ...st.best, [key]: best }, pending: { ...st.pending, [key]: false } }))
    })
  },
}))

export interface FurnitureLine {
  item: ItemNode
  name: string
  best: ProductMatch | null
  /** Parsed EGP amount, or null when unpriced/foreign/still loading. */
  price: number | null
  loading: boolean
}

export interface Bill {
  finishes: PricedLine[]
  finishesTotal: number
  furniture: FurnitureLine[]
  furnitureTotal: number
  total: number
  /** True when any line is an estimate, unpriced, or still resolving — render with a ~. */
  approx: boolean
}

/** Non-reactive total — same math as useBill, read straight off the stores. Used by the
 *  chat's checkpoint cards to compute a before/after delta around a turn's mutations. */
export function billTotalSnapshot(): number {
  const scene = useScene.getState().scene
  const grade = useShopDrawer.getState().grade
  const best = useBestMatches.getState().best
  const finishesTotal = linesTotal(finishLines(scene).map((l) => priceLine(l, grade)))
  const furnitureTotal = scene.items.reduce(
    (sum, it) => sum + (parsePrice(best[it.assetKey]?.price) ?? 0), 0)
  return finishesTotal + furnitureTotal
}

/** The live bill. Recomputes on any scene mutation or grade switch. */
export function useBill(): Bill {
  const scene = useScene((s) => s.scene)
  const grade = useShopDrawer((s) => s.grade)
  const best = useBestMatches((s) => s.best)
  const pending = useBestMatches((s) => s.pending)
  const ensure = useBestMatches((s) => s.ensure)
  // Catalog readiness is real state, not a bare re-render nudge — it must invalidate the
  // memo below, otherwise the bill stays unpriced after the async catalog lands.
  const [catalogReady, setCatalogReady] = useState(finishesReady())

  // Price catalog lands async once; furniture matches resolve per asset key.
  useEffect(() => { loadFinishes().then(() => setCatalogReady(finishesReady())) }, [])
  useEffect(() => { for (const it of scene.items) ensure(it.assetKey) }, [scene.items, ensure])

  return useMemo(() => {
    const finishes = finishLines(scene).map((l) => priceLine(l, grade))
    const finishesTotal = linesTotal(finishes)

    const furniture: FurnitureLine[] = scene.items.map((item) => {
      const match = best[item.assetKey] ?? null
      return {
        item,
        name: getAsset(item.assetKey)?.name ?? item.assetKey,
        best: match,
        price: parsePrice(match?.price),
        loading: !(item.assetKey in best),
      }
    })
    const furnitureTotal = furniture.reduce((sum, f) => sum + (f.price ?? 0), 0)

    const approx =
      finishes.some((l) => l.estimate || l.cost == null) ||
      furniture.some((f) => f.loading || f.price == null || f.best?.price?.trim().startsWith('~'))

    return { finishes, finishesTotal, furniture, furnitureTotal, total: finishesTotal + furnitureTotal, approx }
  }, [scene, grade, best, pending, catalogReady]) // eslint-disable-line react-hooks/exhaustive-deps
}
