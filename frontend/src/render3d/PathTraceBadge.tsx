/**
 * Path-trace progress chip — quiet "developing" indicator while the frame refines. Rendered
 * OUTSIDE the canvas. Lives in its own module (not PathTracer.tsx) so it carries NONE of the
 * heavy `three-gpu-pathtracer` weight: the tracer itself is lazy-loaded and only pulled in
 * when a dev enables it, while this badge just reads the shared store.
 */
import { usePathTrace, MAX_SAMPLES } from './path-trace-store'

export default function PathTraceBadge() {
  const tracing = usePathTrace((s) => s.tracing)
  const samples = usePathTrace((s) => s.samples)
  if (!tracing) return null
  const done = samples >= MAX_SAMPLES
  return (
    <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-2 rounded-full border border-hairline bg-panel/90 px-3 py-1 shadow-sm backdrop-blur">
      <span className={`h-1.5 w-1.5 rounded-full ${done ? 'bg-emerald-500/80' : 'bg-brass animate-pulse'}`} />
      <span className="font-data text-[10.5px] text-ink-soft">
        {done ? 'render settled' : `rendering · ${Math.min(99, Math.round((samples / MAX_SAMPLES) * 100))}%`}
      </span>
    </div>
  )
}
