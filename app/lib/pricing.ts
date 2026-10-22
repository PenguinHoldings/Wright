'use client'

/**
 * What Wright charges for (docs/archive/REWORK.md §0): designing is free up to an allowance, the package is
 * unlocked once per apartment, and a monthly designer pass lifts the allowance. Payments are not
 * open yet: the buttons record the intent (the funnel's conversion numbers) and early users get
 * the package free. The prices are placeholders the owner sets.
 */
import { useSyncExternalStore } from 'react'
import { track } from './analytics'

export const UNLOCK_EGP = 7500
export const PASS_EGP_MONTH = 750

const KEY = 'wright.unlocked'
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

export function isUnlocked(): boolean {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

/** True once this browser has unlocked the package (false while rendering on the server). */
export const useUnlocked = () => useSyncExternalStore(subscribe, isUnlocked, () => false)

/** "Unlock the package" was pressed: record it, and open the package (free while payments are closed). */
export function unlockPackage(from: string) {
  track('unlock_clicked', { from, price_egp: UNLOCK_EGP })
  try { localStorage.setItem(KEY, '1') } catch { /* the package still opens for this visit */ }
  listeners.forEach((fn) => fn())
}

/** "Designer pass" was pressed: record it (nothing to open yet). */
export function wantPass(from: string) {
  track('pass_clicked', { from, price_egp_month: PASS_EGP_MONTH })
}
