'use client'
import { uuid } from './uuid'

/**
 * First-party funnel analytics: batched, cookieless, fire-and-forget (never breaks a flow).
 * A random session id in localStorage stitches one visitor's steps together.
 */
type Props = Record<string, string | number | boolean | null>

const queue: { name: string; props: Props }[] = []
let timer: ReturnType<typeof setTimeout> | null = null

function sessionId(): string {
  try {
    let id = localStorage.getItem('wright.session')
    if (!id) {
      id = uuid().replace(/-/g, '')
      localStorage.setItem('wright.session', id)
    }
    return id
  } catch {
    return 'anonymous'
  }
}

function flush() {
  timer = null
  if (!queue.length) return
  const body = JSON.stringify({ session_id: sessionId(), events: queue.splice(0, 25) })
  try {
    if (!navigator.sendBeacon?.('/api/events', new Blob([body], { type: 'application/json' }))) {
      void fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
    }
  } catch { /* analytics must never break the app */ }
}

export function track(name: string, props: Props = {}) {
  if (typeof window === 'undefined') return
  queue.push({ name, props })
  if (!timer) timer = setTimeout(flush, 800)
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', flush)
