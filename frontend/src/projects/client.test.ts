import { describe, it, expect, vi, afterEach } from 'vitest'
import type { Scene } from '../scene/types'
import * as api from './client'

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body })
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => vi.unstubAllGlobals())

describe('projects client', () => {
  it('lists projects', async () => {
    const f = mockFetch(200, [{ id: 'p1', name: 'A' }])
    const r = await api.listProjects()
    expect(r).toEqual([{ id: 'p1', name: 'A' }])
    expect(f).toHaveBeenCalledWith('/api/projects', expect.objectContaining({ headers: expect.any(Object) }))
  })

  it('creates a project with name + scene', async () => {
    const f = mockFetch(201, { id: 'p2', name: 'Room' })
    const scene = { name: 'Room' } as unknown as Scene
    await api.createProject('Room', scene)
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/projects')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ name: 'Room', scene: { name: 'Room' } })
  })

  it('resolves undefined on a 204 delete (no body parse)', async () => {
    mockFetch(204, null)
    await expect(api.deleteProject('p1')).resolves.toBeUndefined()
  })

  it('throws on an error status', async () => {
    mockFetch(404, {})
    await expect(api.getProject('nope')).rejects.toThrow('404')
  })
})
