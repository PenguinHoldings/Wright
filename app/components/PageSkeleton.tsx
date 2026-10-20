import Header from '@/components/flow/Header'

/**
 * A page that is on its way: the header where it will be and the shape of a title and a few
 * blocks, breathing — so moving between pages never shows an empty screen.
 */
export default function PageSkeleton({ step }: { step?: string }) {
  return (
    <main data-testid="page-skeleton" aria-busy="true" className="min-h-dvh bg-ground">
      <Header step={step} />
      <div className="mx-auto max-w-4xl animate-pulse px-5 py-10">
        <div className="h-8 w-2/3 max-w-sm rounded-lg bg-inset" />
        <div className="mt-3 h-4 w-full max-w-md rounded bg-inset" />
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <div className="h-36 rounded-3xl bg-inset" />
          <div className="h-36 rounded-3xl bg-inset" />
          <div className="h-36 rounded-3xl bg-inset md:col-span-2" />
        </div>
      </div>
    </main>
  )
}
