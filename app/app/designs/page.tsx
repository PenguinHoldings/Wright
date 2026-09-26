import type { Metadata } from 'next'
import Header from '@/components/flow/Header'
import DesignsList from '@/components/flow/DesignsList'

export const metadata: Metadata = { title: 'Your designs · Wright', robots: { index: false } }

export default function DesignsPage() {
  return (
    <main className="min-h-dvh bg-ground">
      <Header step="Your designs" />
      <section className="mx-auto max-w-4xl px-5 py-10">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em] md:text-[34px]">Your designs</h1>
        <DesignsList />
      </section>
    </main>
  )
}
