import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { NextResponse } from 'next/server'

const ASSET_ROOT = resolve(process.cwd(), '..', 'frontend', 'public', 'assets')

function isLocalRequest(request: Request): boolean {
  return ['localhost', '127.0.0.1'].includes(new URL(request.url).hostname)
}

function cdnUrl(path: string[]): URL | null {
  const base = process.env.ASSET_BASE_URL ?? process.env.R2_PUBLIC_BASE_URL
  if (!base) return null
  return new URL(`/assets/${path.map(encodeURIComponent).join('/')}`, `${base.replace(/\/$/, '')}/`)
}

export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  if (!isLocalRequest(request)) {
    const target = cdnUrl(path)
    if (!target) return new NextResponse('asset CDN is not configured', { status: 503 })
    return NextResponse.redirect(target, 307)
  }
  const target = resolve(ASSET_ROOT, ...path)
  if (!(target === ASSET_ROOT || target.startsWith(`${ASSET_ROOT}${sep}`))) {
    return new NextResponse('invalid asset path', { status: 400 })
  }
  try {
    const body = await readFile(target)
    return new NextResponse(body, {
      headers: {
        'Content-Type': target.endsWith('.glb') ? 'model/gltf-binary' : 'application/octet-stream',
        'Cache-Control': 'public, max-age=3600',
      },
    })
  } catch {
    return new NextResponse('asset not found', { status: 404 })
  }
}
