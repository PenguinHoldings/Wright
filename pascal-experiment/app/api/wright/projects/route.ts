import { NextResponse } from 'next/server'
import { createProjectDocument } from '@/lib/project-document'
import { DEFAULT_SCENE } from '@/lib/default-scene'
import { wrightToPascal } from '@/lib/wright-pascal'
import type { WrightScene } from '@/lib/wright-types'

function emptyScene(name: string): WrightScene {
  return {
    id: crypto.randomUUID(), name, walls: [], zones: [], openings: [], items: [], annotations: [],
    lighting: 'soft_diffuse',
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { name?: string; mode?: 'blank' | 'example' }
  const name = body.name?.trim().slice(0, 120) || 'Untitled home'
  const source = body.mode === 'example'
    ? { ...structuredClone(DEFAULT_SCENE), id: crypto.randomUUID(), name }
    : emptyScene(name)
  const document = createProjectDocument(wrightToPascal(source), { name })
  const apiOrigin = process.env.WRIGHT_API_ORIGIN
  if (!apiOrigin) {
    return NextResponse.json(
      { detail: 'WRIGHT_API_ORIGIN is not configured' },
      { status: 503 },
    )
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const authorization = request.headers.get('authorization')
  const devUser = request.headers.get('x-dev-user')
  if (authorization) headers.Authorization = authorization
  if (devUser) headers['X-Dev-User'] = devUser
  const response = await fetch(`${apiOrigin}/api/projects`, {
    method: 'POST', headers, body: JSON.stringify({ name, scene: document }), cache: 'no-store',
  })
  const payload = await response.json().catch(() => null)
  return payload == null ? new NextResponse(null, { status: response.status }) : NextResponse.json(payload, { status: response.status })
}
