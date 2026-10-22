/**
 * The room's 3D scene (docs/goal-unit-3d.md): fetched only when the visitor opens the 3D tab, so the
 * room page's first load carries none of it. `?t=` the tier, `?s=` the unit's swaps (the other rooms
 * are dressed as chosen; this room's options come as looks the page applies itself).
 */
import { NextResponse, type NextRequest } from 'next/server'
import { decodeChoices, unitRoomScene } from '@wright/engine'
import { bookFor, findUnit, tierOf } from '@/lib/units'

export async function GET(req: NextRequest, { params }: { params: Promise<{ compound: string; unit: string; room: string }> }) {
  const { compound, unit, room } = await params
  const ref = findUnit(compound, unit)
  const q = req.nextUrl.searchParams
  const book = ref ? bookFor(ref.planId, tierOf(q.get('t'))) : null
  if (!book || !book.rooms.some((r) => r.id === room)) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const scene = unitRoomScene(book, room, decodeChoices(book, q.get('s')))
  return NextResponse.json(scene, { headers: { 'cache-control': 'public, max-age=300' } })
}
