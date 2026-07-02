/**
 * useSources — load buyable products for a selection, with loading/error state. Pass `null`
 * to stay idle (e.g. a collapsed panel). Results come through the localStorage-memoized
 * `fetchSources`, so re-selecting a piece resolves instantly.
 */
import { useEffect, useState } from 'react'
import { fetchSources, type SourceRequest, type SourceResult } from './client'

interface State {
  result: SourceResult | null
  loading: boolean
  error: boolean
}

const IDLE: State = { result: null, loading: false, error: false }

export function useSources(req: SourceRequest | null): State {
  const [state, setState] = useState<State>(IDLE)
  // Serialize the request so the effect re-runs only when the actual target changes.
  const key = req ? (req.kind === 'item' ? `item:${req.assetKey}` : `material:${req.query}`) : null

  useEffect(() => {
    if (!req) {
      setState(IDLE)
      return
    }
    let alive = true
    setState({ result: null, loading: true, error: false })
    fetchSources(req).then((result) => {
      if (!alive) return
      const empty = !result.exact.length && !result.similar.length
      setState({ result, loading: false, error: empty })
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return state
}
