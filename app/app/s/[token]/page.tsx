import { Design, GRADE_LABEL, compile, look as getLook, plan as getPlan } from '@wright/engine'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import DesignBook from '@/components/book/DesignBook'
import SharedRoom from '@/components/book/SharedRoom'
import Header from '@/components/flow/Header'
import { decodeDesign, posterFor } from '@/lib/share'
import Track from '@/components/Track'

type Props = { params: Promise<{ token: string }> }

/** A short link (/s/<token>, branch `app`): a shared room's picture and design, kept by the API. */
interface Shared { title: string; subtitle: string | null; image_url: string; design: Design | null }

const API = process.env.WRIGHT_API_ORIGIN ?? 'http://127.0.0.1:8000'

// One fetch per request for both the metadata and the page (each read is counted as an open).
const sharedRoom = cache(async (token: string): Promise<Shared | null> => {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(token)) return null
  try {
    const r = await fetch(`${API}/api/share/${token}`, { cache: 'no-store' })
    if (!r.ok) return null
    const body = (await r.json()) as Omit<Shared, 'design'> & { design: unknown }
    const parsed = body.design ? Design.safeParse(body.design) : null
    return { title: body.title, subtitle: body.subtitle, image_url: body.image_url, design: parsed?.success ? parsed.data : null }
  } catch {
    return null
  }
})

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const token = (await params).token
  const d = decodeDesign(token)
  if (!d) {
    const s = await sharedRoom(token)
    if (!s) return { title: 'Wright' }
    const description = 'Designed room by room with pieces you can buy. Design yours with Wright.'
    return {
      title: s.title,
      description,
      openGraph: { title: s.title, description, images: [{ url: s.image_url }], type: 'article' },
      twitter: { card: 'summary_large_image', title: s.title, description, images: [s.image_url] },
    }
  }
  const c = compile(d)
  const look = getLook(d.look)
  const plan = getPlan(d.plan)
  const total = `EGP ${(c.bom.total / 1_000_000).toFixed(2)}M`
  const title = `${look.name} · ${plan.name} — ${total}`
  const description = `${GRADE_LABEL[d.grade]} finishing, furniture and labour, priced line by line. Designed with Wright.`
  const image = posterFor(plan.id, look.id, 'reception')
  return {
    title,
    description,
    openGraph: { title, description, images: [{ url: image, width: 1200, height: 857 }], type: 'article' },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  }
}

export default async function SharedBook({ params }: Props) {
  const token = (await params).token
  const d = decodeDesign(token)
  if (!d) {
    const s = await sharedRoom(token)
    if (!s) notFound()
    return (
      <main className="min-h-dvh bg-ground">
        <Header right={<Link href="/start" className="rounded-full bg-ink px-4 py-2 text-[13px] font-medium text-panel">Design yours</Link>} />
        <SharedRoom image={s.image_url} title={s.title} subtitle={s.subtitle} design={s.design} />
      </main>
    )
  }
  const c = compile(d)
  return (
    <main className="min-h-dvh bg-ground">
      <Header right={<Link href={`/start/budget?plan=${d.plan}&look=${d.look}`} className="rounded-full bg-ink px-4 py-2 text-[13px] font-medium text-panel">Design yours</Link>} />
      <Track name="share_opened" props={{ look: d.look, plan: d.plan }} />
      <DesignBook c={c} />
    </main>
  )
}
