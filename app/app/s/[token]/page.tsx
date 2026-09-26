import { GRADE_LABEL, compile, look as getLook, plan as getPlan } from '@wright/engine'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import DesignBook from '@/components/book/DesignBook'
import Header from '@/components/flow/Header'
import { decodeDesign, posterFor } from '@/lib/share'
import Track from '@/components/Track'

type Props = { params: Promise<{ token: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = decodeDesign((await params).token)
  if (!d) return { title: 'Wright' }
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
  const d = decodeDesign((await params).token)
  if (!d) notFound()
  const c = compile(d)
  return (
    <main className="min-h-dvh bg-ground">
      <Header right={<Link href={`/start/budget?plan=${d.plan}&look=${d.look}`} className="rounded-full bg-ink px-4 py-2 text-[13px] font-medium text-panel">Design yours</Link>} />
      <Track name="share_opened" props={{ look: d.look, plan: d.plan }} />
      <DesignBook c={c} />
    </main>
  )
}
