import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { track } from './track'

// Runs in the default node env (no DOM) — track() must work with localStorage/document absent,
// which is also the real "SSR / no-storage" degradation path.
describe('analytics track', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, status: 204 } as Response)))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('batches events and flushes on the timer with a session_id', async () => {
    track('home_viewed')
    track('chat_sent', { chars: 5 })
    expect(fetch).not.toHaveBeenCalled() // queued, not sent yet
    await vi.advanceTimersByTimeAsync(5001)
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(String(url)).toContain('/api/events')
    const body = JSON.parse((init as RequestInit).body as string)
    expect(typeof body.session_id).toBe('string')
    expect(body.session_id.length).toBeGreaterThan(0)
    expect(body.events.map((e: { name: string }) => e.name)).toEqual(['home_viewed', 'chat_sent'])
  })

  it('never throws even if fetch is broken', () => {
    vi.stubGlobal('fetch', () => { throw new Error('network down') })
    expect(() => track('render_started')).not.toThrow()
  })
})
