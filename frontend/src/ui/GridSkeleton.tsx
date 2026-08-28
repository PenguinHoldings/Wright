/**
 * GridSkeleton — a shimmer placeholder grid shown while a card list is loading, so a picker or
 * catalog opens to a calm layout instead of blank text then a pop of content. Cheap, staggered.
 */
export default function GridSkeleton({ count = 8, cols = 'grid-cols-3 sm:grid-cols-4' }: { count?: number; cols?: string }) {
  return (
    <div className={`grid gap-3 ${cols}`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex flex-col overflow-hidden rounded-xl border border-hairline">
          <div className="aspect-square w-full animate-pulse bg-inset" style={{ animationDelay: `${i * 40}ms` }} />
          <div className="flex flex-col gap-1.5 px-2 py-2">
            <div className="h-3 w-full animate-pulse rounded bg-inset" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-inset" />
          </div>
        </div>
      ))}
    </div>
  )
}
