import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { NextResponse } from 'next/server'

const ASSET_ROOT = resolve(process.cwd(), '..', 'frontend', 'public', 'assets')

export async function GET(_request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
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
