import { afterEach, describe, expect, it } from 'vitest'
import { GET as getAsset } from '../app/assets/[...path]/route'
import { GET as getTexture } from '../app/textures/[...path]/route'

const CDN = 'https://cdn.wright.test'

function savedEnv() {
  return {
    ASSET_BASE_URL: process.env.ASSET_BASE_URL,
    TEXTURE_BASE_URL: process.env.TEXTURE_BASE_URL,
    R2_PUBLIC_BASE_URL: process.env.R2_PUBLIC_BASE_URL,
  }
}

function restoreEnv(saved: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}

function clearCdnEnv() {
  delete process.env.ASSET_BASE_URL
  delete process.env.TEXTURE_BASE_URL
  delete process.env.R2_PUBLIC_BASE_URL
}

function params(path: string[]) {
  return { params: Promise.resolve({ path }) }
}

afterEach(() => {
  // Each test sets its own env explicitly; restore happens per-test via savedEnv.
})

describe('asset route', () => {
  it('redirects non-local requests to the configured CDN', async () => {
    const saved = savedEnv()
    process.env.R2_PUBLIC_BASE_URL = CDN
    try {
      const res = await getAsset(new Request('https://app.wright.test/assets/ikea/00349444.glb'), params(['ikea', '00349444.glb']))
      expect(res.status).toBe(307)
      expect(res.headers.get('location')).toBe(`${CDN}/assets/ikea/00349444.glb`)
    } finally {
      restoreEnv(saved)
    }
  })

  it('returns 503 for non-local requests when no CDN is configured', async () => {
    const saved = savedEnv()
    clearCdnEnv()
    try {
      const res = await getAsset(new Request('https://app.wright.test/assets/ikea/00349444.glb'), params(['ikea', '00349444.glb']))
      expect(res.status).toBe(503)
    } finally {
      restoreEnv(saved)
    }
  })

  it('never serves the filesystem to non-local hosts even when the file exists', async () => {
    const saved = savedEnv()
    process.env.R2_PUBLIC_BASE_URL = CDN
    try {
      const res = await getAsset(new Request('https://app.wright.test/assets/ikea/00349444.glb'), params(['ikea', '00349444.glb']))
      expect(res.status).toBe(307)
      expect(res.headers.get('location')).toContain('/assets/ikea/00349444.glb')
    } finally {
      restoreEnv(saved)
    }
  })

  it('encodes nested paths in the CDN redirect', async () => {
    const saved = savedEnv()
    process.env.R2_PUBLIC_BASE_URL = `${CDN}/`
    try {
      const res = await getAsset(new Request('https://app.wright.test/assets/a%20b/c.glb'), params(['a b', 'c.glb']))
      expect(res.status).toBe(307)
      expect(res.headers.get('location')).toBe(`${CDN}/assets/a%20b/c.glb`)
    } finally {
      restoreEnv(saved)
    }
  })

  it('serves an existing file to localhost with the GLB content type', async () => {
    const res = await getAsset(new Request('http://localhost:5190/assets/ikea/00349444.glb'), params(['ikea', '00349444.glb']))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('model/gltf-binary')
  })

  it('treats 127.0.0.1 as a local fallback host', async () => {
    const res = await getAsset(new Request('http://127.0.0.1:5190/assets/ikea/00349444.glb'), params(['ikea', '00349444.glb']))
    expect(res.status).toBe(200)
  })

  it('returns 404 for a missing localhost file', async () => {
    const res = await getAsset(
      new Request('http://localhost:5190/assets/__definitely_missing_12345.glb'),
      params(['__definitely_missing_12345.glb']),
    )
    expect(res.status).toBe(404)
  })

  it('rejects path traversal from localhost with 400', async () => {
    const res = await getAsset(new Request('http://localhost:5190/assets/x'), params(['..', '..', 'secret']))
    expect(res.status).toBe(400)
  })
})

describe('texture route', () => {
  it('redirects non-local requests to the configured CDN', async () => {
    const saved = savedEnv()
    process.env.R2_PUBLIC_BASE_URL = CDN
    try {
      const res = await getTexture(
        new Request('https://app.wright.test/textures/plastered-wall/plastered_wall_03_ao_2k.jpg'),
        params(['plastered-wall', 'plastered_wall_03_ao_2k.jpg']),
      )
      expect(res.status).toBe(307)
      expect(res.headers.get('location')).toBe(`${CDN}/textures/plastered-wall/plastered_wall_03_ao_2k.jpg`)
    } finally {
      restoreEnv(saved)
    }
  })

  it('returns 503 for non-local requests when no CDN is configured', async () => {
    const saved = savedEnv()
    clearCdnEnv()
    try {
      const res = await getTexture(
        new Request('https://app.wright.test/textures/plastered-wall/plastered_wall_03_ao_2k.jpg'),
        params(['plastered-wall', 'plastered_wall_03_ao_2k.jpg']),
      )
      expect(res.status).toBe(503)
    } finally {
      restoreEnv(saved)
    }
  })

  it('encodes nested paths in the CDN redirect', async () => {
    const saved = savedEnv()
    process.env.R2_PUBLIC_BASE_URL = CDN
    try {
      const res = await getTexture(new Request('https://app.wright.test/textures/a%20b/c.jpg'), params(['a b', 'c.jpg']))
      expect(res.status).toBe(307)
      expect(res.headers.get('location')).toBe(`${CDN}/textures/a%20b/c.jpg`)
    } finally {
      restoreEnv(saved)
    }
  })

  it('serves an existing file to localhost with the JPEG content type', async () => {
    const res = await getTexture(
      new Request('http://localhost:5190/textures/plastered-wall/plastered_wall_03_ao_2k.jpg'),
      params(['plastered-wall', 'plastered_wall_03_ao_2k.jpg']),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/jpeg')
  })

  it('returns 404 for a missing localhost file', async () => {
    const res = await getTexture(
      new Request('http://localhost:5190/textures/__definitely_missing_12345.jpg'),
      params(['__definitely_missing_12345.jpg']),
    )
    expect(res.status).toBe(404)
  })

  it('rejects path traversal from localhost with 400', async () => {
    const res = await getTexture(new Request('http://localhost:5190/textures/x'), params(['..', '..', 'secret']))
    expect(res.status).toBe(400)
  })
})
