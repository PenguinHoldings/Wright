/**
 * ChunkBoundary — a small error boundary for lazily-loaded UI. A code-split chunk can fail to
 * download (flaky network, a deploy that rotated the hashed filename mid-session). Without this,
 * that error propagates to the ROOT boundary and white-screens the whole app. Scoped here it
 * shows a quiet retry that re-attempts the import, leaving the rest of the app up.
 */
import { Component, type ReactNode } from 'react'

export default class ChunkBoundary extends Component<{ children: ReactNode }, { failed: boolean; key: number }> {
  state = { failed: false, key: 0 }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(err: Error) { console.warn('[chunk] failed to load:', err?.message) }
  render() {
    if (this.state.failed) {
      return (
        <div className="absolute inset-0 z-10 grid place-items-center bg-ground">
          <div className="text-center">
            <p className="text-[13px] text-ink-soft">This tab didn’t load.</p>
            <button
              onClick={() => this.setState((s) => ({ failed: false, key: s.key + 1 }))}
              className="mt-3 rounded-lg bg-brass px-4 py-1.5 text-[12.5px] font-semibold text-white transition-opacity hover:opacity-90"
            >Retry</button>
          </div>
        </div>
      )
    }
    // Remount the subtree (new key) on retry so React re-attempts the dynamic import.
    return <div key={this.state.key} className="contents">{this.props.children}</div>
  }
}
