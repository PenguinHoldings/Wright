import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { NextResponse } from 'next/server'

const TEXTURE_ROOT = resolve(process.cwd(), '..', 'frontend', 'public', 'textures')
const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

function isLocalRequest(request: Request): boolean {
  return ['localhost', '127.0.0.1'].includes(new URL(request.url).hostname)
}

function cdnUrl(path: string[]): URL | null {
  const base = process.env.TEXTURE_BASE_URL ?? process.env.ASSET_BASE_URL ?? process.env.R2_PUBLIC_BASE_URL
  if (!base) return null
  return new URL(`/textures/${path.map(encodeURIComponent).join('/')}`, `${base.replace(/\/$/, '')}/`)
}

export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  if (!isLocalRequest(request)) {
    const target = cdnUrl(path)
    if (!target) return new NextResponse('texture CDN is not configured', { status: 503 })
    return NextResponse.redirect(target, 307)
  }
  const target = resolve(TEXTURE_ROOT, ...path)
  if (!(target === TEXTURE_ROOT || target.startsWith(`${TEXTURE_ROOT}${sep}`))) {
    return new NextResponse('invalid texture path', { status: 400 })
  }
  try {
    const body = await readFile(target)
    return new NextResponse(body, {
      headers: {
        'Content-Type': CONTENT_TYPES[extname(target).toLowerCase()] ?? 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  } catch {
    return new NextResponse('texture not found', { status: 404 })
  }
}
