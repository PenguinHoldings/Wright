/**
 * First-party funnel analytics (Stage E) — where people drop, what they render, if they return.
 *
 * Deliberately tiny and first-party: no third-party tracker, no cookies, no PII. A random
 * `session_id` (localStorage) stitches one visitor's steps together; the backend attaches the
 * user id when a bearer token is present. Events are queued and flushed in small batches — on a
 * timer and on page-hide (via `sendBeacon`, which survives navigation) — so instrumentation is
 * never on a user's critical path and a lost flush costs at most a few events.
 *
 * `track()` never throws and never blocks: analytics must not be able to break a user flow.
 */
import { apiUrl } from '../api-base'
import { bearerHeader } from '../auth/store'

export type EventName =
  | 'home_viewed'
  | 'project_created'
  | 'example_opened'
  | 'room_built'
  | 'plan_imported'
  | 'chat_sent'
  | 'render_started'
  | 'render_done'
  | 'render_failed'
  | 'share_created'

interface QueuedEvent { name: EventName; props?: Record<string, string | number | boolean> }

const SESSION_KEY = 'wright.session.v1'
const FLUSH_MS = 5000
const MAX_QUEUE = 25

function sessionId(): string {
  try {
    let id = localStorage.getItem(SESSION_KEY)
    if (!id) {
      id = (crypto.randomUUID?.() ?? `s_${Date.now()}_${Math.random().toString(36).slice(2)}`)
      localStorage.setItem(SESSION_KEY, id)
    }
    return id
  } catch {
    return 'anon'
  }
}

let queue: QueuedEvent[] = []
let timer: ReturnType<typeof setTimeout> | null = null

function scheduleFlush(): void {
  if (timer !== null) return
  timer = setTimeout(() => { timer = null; void flush() }, FLUSH_MS)
}

async function flush(useBeacon = false): Promise<void> {
  if (queue.length === 0) return
  const batch = queue.slice(0, MAX_QUEUE)
  queue = queue.slice(MAX_QUEUE)
  const body = JSON.stringify({ session_id: sessionId(), events: batch })
  const url = apiUrl('/api/events')
  try {
    // On page-hide, sendBeacon is the only transport that reliably survives the unload. It
    // can't carry an auth header, but anonymous attribution is fine for a departing session.
    if (useBeacon && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }))
    } else {
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...bearerHeader() },
        body,
        keepalive: true,
      })
    }
  } catch {
    // Drop on failure — never retry-storm, never surface. Requeue is intentionally skipped so
    // a persistently-down endpoint can't grow the queue without bound.
  }
  if (queue.length > 0) scheduleFlush()
}

/** Record one funnel event. Fire-and-forget; safe to call anywhere. */
export function track(name: EventName, props?: Record<string, string | number | boolean>): void {
  try {
    queue.push({ name, props })
    if (queue.length >= MAX_QUEUE) void flush()
    else scheduleFlush()
  } catch {
    /* analytics must never throw into a caller */
  }
}

// Flush on the way out so the last steps of a session aren't lost. `visibilitychange` →
// hidden covers mobile/tab-switch where `pagehide`/`beforeunload` may not fire.
if (typeof document !== 'undefined') {
  const onHide = () => { if (document.visibilityState === 'hidden') void flush(true) }
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', () => void flush(true))
}
