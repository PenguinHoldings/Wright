/**
 * Root error boundary — a thrown render error unmounts the whole React tree and leaves a
 * blank white window with no clue why. This catches it, shows the message (so it can be
 * reported), and offers a reload instead of a dead page.
 */
import { Component, type ReactNode } from 'react'

interface State {
  error: Error | null
}

export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: unknown) {
    // Keep the details in the console for debugging.
    console.error('Wright crashed:', error, info)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="grid min-h-screen w-screen place-items-center bg-ground p-6 text-ink">
        <div className="max-w-[440px] text-center">
          <div className="text-[18px] font-semibold tracking-tight">Something went wrong</div>
          <p className="mt-2 text-[13px] text-mute">The app hit an unexpected error. Your saved work is safe — reload to continue.</p>
          <pre className="mt-4 max-h-[160px] overflow-auto rounded-lg border border-hairline bg-inset p-3 text-left font-data text-[11.5px] text-ink-soft">
            {this.state.error.message}
          </pre>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-brass px-4 py-2 text-[13.5px] font-semibold text-white hover:opacity-90"
          >
            Reload
          </button>
        </div>
      </div>
    )
  }
}
