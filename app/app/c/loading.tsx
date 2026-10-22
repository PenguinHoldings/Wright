/**
 * Shown at once while a compound, unit, room or list page renders: the shape of the page in grey
 * (bar, title, the plan's frame, a tier switch, cards), so nothing jumps when it arrives.
 */
export default function Loading() {
  const bone = 'animate-pulse rounded-lg bg-wash'
  return (
    <main className="min-h-dvh bg-page" aria-busy="true">
      <div className="h-[57px] border-b border-rule pt-[env(safe-area-inset-top)]" />
      <section className="mx-auto max-w-3xl px-4 pt-5">
        <div className={`${bone} h-3.5 w-40`} />
        <div className={`${bone} mt-2.5 h-7 w-56`} />
        <div className={`${bone} mt-2.5 h-3.5 w-64`} />
        <div className={`${bone} mt-6 aspect-[4/3] w-full rounded-2xl`} />
        <div className={`${bone} mt-6 h-12 w-full rounded-full`} />
        <div className={`${bone} mt-6 h-9 w-48`} />
        {[0, 1, 2].map((i) => (
          <div key={i} className="mt-6 rounded-2xl border border-rule p-3">
            <div className="flex gap-2">
              <div className={`${bone} aspect-square w-2/5 rounded-xl`} />
              <div className={`${bone} aspect-square w-1/5 rounded-xl`} />
              <div className={`${bone} aspect-square w-1/5 rounded-xl`} />
            </div>
            <div className={`${bone} mt-3 h-4 w-32`} />
          </div>
        ))}
      </section>
    </main>
  )
}
