import type { Metadata } from 'next'
import Header from '@/components/flow/Header'

export const metadata: Metadata = { title: 'Privacy · Wright' }

/**
 * What Wright keeps and why, written from what the code actually stores (backend/models.py).
 * NEXT_PUBLIC_CONTACT_EMAIL must be set before launch; the owner should review this text.
 */
const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL

export default function Privacy() {
  const h = 'mt-8 text-[17px] font-semibold'
  const p = 'mt-2 text-[15px] leading-7 text-ink-soft'
  return (
    <main className="min-h-dvh bg-ground">
      <Header />
      <article className="mx-auto max-w-2xl px-5 pb-20 pt-8">
        <h1 className="text-[28px] font-semibold tracking-[-0.02em]">Privacy</h1>
        <p className={p}>Wright helps you design the apartment you are finishing. This page says what we keep, why, and how to have it removed.</p>

        <h2 className={h}>What we keep</h2>
        <ul className={`${p} list-disc pl-5`}>
          <li><b>Your design</b>: the apartment layout, the rooms you swiped and the choices your designer made. It is kept in your browser, and on our servers when you save it or sign in.</li>
          <li><b>Your account</b>, if you sign in: your email address.</li>
          <li><b>A visitor id</b>: a random number your browser keeps so we can count free room designs before you sign in.</li>
          <li><b>Pictures you share</b>: when you press Share, a picture of your room and your design are stored behind a link. Anyone with the link can see them. Links last a year.</li>
          <li><b>“Make it real” requests</b>: the name, mobile number, area and timing you give us, with your design.</li>
          <li><b>Usage</b>: which steps were used and when (for example, “a room was designed”), to improve Wright and to keep it within its daily limits.</li>
        </ul>

        <h2 className={h}>How we use it</h2>
        <p className={p}>To design your rooms, to show the people you share with what you made, and, only when you ask us to make your home real, to call you and introduce you to designers, workshops, contractors or showrooms who can do the work. We share your name, number and design with them only for that request. We do not sell your information.</p>

        <h2 className={h}>Who helps us run Wright</h2>
        <p className={p}>Our servers and storage are hosted by Render, Supabase and Cloudflare. To design a room, a description of your taste and the room’s plan are sent to an AI model provider (through OpenRouter); your name and number are never sent there.</p>

        <h2 className={h}>Removing your information</h2>
        <p className={p}>Signed in, you can delete your account; that removes your saved designs, shared links, “make it real” requests and usage records, and anonymises the rest. {CONTACT ? <>You can also write to <a className="underline" href={`mailto:${CONTACT}`}>{CONTACT}</a> and we will remove anything we hold about you.</> : 'You can also ask us to remove anything we hold about you.'}</p>
      </article>
    </main>
  )
}
