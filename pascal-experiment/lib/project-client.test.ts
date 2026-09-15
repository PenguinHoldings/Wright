import { afterEach, describe, expect, it, vi } from 'vitest'
import { createProject, deleteProject, listProjects, renameProject } from './project-client'

function response(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => vi.unstubAllGlobals())

describe('canonical project client', () => {
  it('loads lightweight Home summaries', async () => {
    const fetchMock = response(200, [{ id: 'p1', name: 'Home', room_count: 2 }])
    await expect(listProjects()).resolves.toEqual([{ id: 'p1', name: 'Home', room_count: 2 }])
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/projects')
  })

  it('creates normalized blank and example homes through the server seam', async () => {
    const fetchMock = response(201, { id: 'p2', name: 'Garden home' })
    await createProject('Garden home', 'blank')
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({ name: 'Garden home', mode: 'blank' })
  })

  it('renames and deletes without shipping a scene payload', async () => {
    const fetchMock = response(200, { id: 'p1', name: 'Renamed' })
    await renameProject('p1', 'Renamed', 3, 7)
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      name: 'Renamed', base_revision: 3, base_domain_revision: 7,
    })
    response(204, null)
    await expect(deleteProject('p1')).resolves.toBeUndefined()
  })
})
