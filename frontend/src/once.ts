/**
 * `once` — collapse concurrent + repeat calls of an idempotent loader into ONE request.
 *
 * Several independent callers boot the same catalogs (App mounts them, Home and the pickers
 * want them too), and React StrictMode invokes every effect twice in dev. Without dedup that
 * is 3-4 identical GETs per page load. `once` keeps the in-flight promise and, once it
 * resolves, keeps the resolved one — so later callers get the cached result for free.
 *
 * A REJECTED promise is dropped, so a loader that failed (backend still booting) is retried on
 * the next call rather than caching the failure forever.
 */
export function once<T>(fn: () => Promise<T>): (() => Promise<T>) & { reset: () => void } {
  let inflight: Promise<T> | null = null

  const run = () => {
    inflight ??= fn().catch((err) => {
      inflight = null // never cache a failure
      throw err
    })
    return inflight
  }
  run.reset = () => { inflight = null }
  return run
}
