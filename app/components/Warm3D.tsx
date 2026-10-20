'use client'

import { useEffect } from 'react'

let warmed = false

/**
 * Fetch the 3D studio while the person is still choosing (a look, a budget, their taste), so the
 * apartment opens on scripts the browser already holds. Waits for an idle moment, once per visit,
 * and stays out of the way of anyone who asked their browser to save data.
 */
export default function Warm3D() {
  useEffect(() => {
    if (warmed) return
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData
    if (saving) return
    warmed = true
    const go = () => {
      void import('@/viewer/Stage').catch(() => { /* the configurator loads it itself */ })
      void import('@/viewer/assets').then((m) => m.warmDecoders()).catch(() => {})
      // The first request for a GPU adapter in a tab takes most of a second (measured: 677 ms, then 5–8 ms):
      // make it here, not when the apartment is waiting to be drawn.
      void (navigator as { gpu?: { requestAdapter?: () => Promise<unknown> } }).gpu?.requestAdapter?.().catch(() => {})
    }
    const idle = (window as { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number }).requestIdleCallback
    if (idle) idle(go, { timeout: 2500 })
    else setTimeout(go, 1200)
  }, [])
  return null
}
