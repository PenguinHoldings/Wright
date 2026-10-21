import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import RoomView from '@/components/unit/RoomView'
import { roomName, t, type UIKey } from '@/lib/i18n'
import { getLang } from '@/lib/lang-server'
import { bookFor, findUnit, tierOf, TIERS } from '@/lib/units'
import { decodeChoices, roomTotals, type Choices } from '@wright/engine'

export const dynamic = 'force-dynamic'
type Props = { params: Promise<{ compound: string; unit: string; room: string }>; searchParams: Promise<Record<string, string | undefined>> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { compound, unit, room } = await params
  const ref = findUnit(compound, unit)
  const r = ref && bookFor(ref.planId, 'comfort').rooms.find((x) => x.id === room)
  if (!ref || !r) return {}
  const lang = await getLang()
  return { title: `${roomName(lang, r.name, r.type)} · ${lang === 'ar' ? ref.c.name.ar : ref.c.name.en} · ${t(lang, 'brand')}` }
}

export default async function RoomPage({ params, searchParams }: Props) {
  const [{ compound, unit, room: roomId }, q, lang] = await Promise.all([params, searchParams, getLang()])
  const ref = findUnit(compound, unit)
  if (!ref) notFound()
  const tier = tierOf(q.t)
  const book = bookFor(ref.planId, tier)
  const room = book.rooms.find((r) => r.id === roomId)
  if (!room) notFound()
  const choices = decodeChoices(book, q.s)
  const keys = book.rooms.flatMap((r) => r.decisions.map((d) => d.key))
  const index = Object.fromEntries(room.decisions.map((d) => [d.key, keys.indexOf(d.key)]))
  const own = new Set(room.decisions.map((d) => d.key))
  const initial: Choices = Object.fromEntries(Object.entries(choices).filter(([k]) => own.has(k)))
  const othersS = Object.entries(choices).filter(([k]) => !own.has(k)).map(([k, v]) => [keys.indexOf(k), v] as const)
    .sort((a, b) => a[0] - b[0]).map(([i, v]) => `${i.toString(36)}.${v.toString(36)}`).join('-')
  const others = book.rooms.filter((r) => r.id !== room.id).reduce((s, r) => s + roomTotals(r, choices).total, 0)
  const L = (x: { en: string; ar: string }) => (lang === 'ar' ? x.ar : x.en)
  return (
    <RoomView
      lang={lang}
      compound={{ id: ref.c.id, name: L(ref.c.name) }}
      unit={{ id: ref.u.id, name: L(ref.u.name) }}
      room={room}
      others={{ total: others }}
      index={index}
      othersS={othersS}
      initial={initial}
      tier={tier}
      tiers={TIERS.map((x) => ({ id: x, label: t(lang, `tier_${x}` as UIKey) }))}
      shared={q.shared === '1'}
    />
  )
}
