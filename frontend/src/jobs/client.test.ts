import { describe, it, expect, vi, afterEach } from 'vitest'
import { runRenderJob } from './client'

function fetchSeq(responses: Array<{ status?: number; body: unknown }>) {
  const fn = vi.fn()
  for (const r of responses) {
    fn.mockResolvedValueOnce({ ok: (r.status ?? 200) < 400, status: r.status ?? 200, json: async () => r.body })
  }
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => vi.unstubAllGlobals())

describe('runRenderJob', () => {
  it('polls queued → running → done and returns the image url', async () => {
    const f = fetchSeq([
      { body: { id: 'j1', status: 'queued', result: null, error: null } },
      { body: { id: 'j1', status: 'running', result: null, error: null } },
      { body: { id: 'j1', status: 'done', result: { image_url: 'https://cdn/r.jpg' }, error: null } },
    ])
    const url = await runRenderJob({ description: 'x', profile_id: 'japandi' }, { intervalMs: 1 })
    expect(url).toBe('https://cdn/r.jpg')
    expect(f).toHaveBeenCalledTimes(3)
    expect(f.mock.calls[0][0]).toBe('/api/jobs/render')
    expect(f.mock.calls[1][0]).toBe('/api/jobs/j1')
  })

  it('throws with the job error message', async () => {
    fetchSeq([
      { body: { id: 'j2', status: 'queued', result: null, error: null } },
      { body: { id: 'j2', status: 'error', result: null, error: 'fal boom' } },
    ])
    await expect(
      runRenderJob({ description: 'x', profile_id: 'japandi' }, { intervalMs: 1 }),
    ).rejects.toThrow('fal boom')
  })
})
