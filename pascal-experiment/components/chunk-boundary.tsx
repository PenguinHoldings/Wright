'use client'

import { Component, type ReactNode } from 'react'

export default class ChunkBoundary extends Component<
  { children: ReactNode; label?: string },
  { failed: boolean; retryKey: number }
> {
  state = { failed: false, retryKey: 0 }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error) {
    console.warn('[pascal-experiment] deferred view failed:', error.message)
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="absolute inset-0 z-30 grid place-items-center bg-ground px-6">
          <div className="max-w-sm text-center">
            <p className="text-[13px] font-medium text-ink">{this.props.label ?? 'This view'} did not load.</p>
            <p className="mt-1 text-[12px] leading-5 text-mute">Check your connection, then retry without leaving the editor.</p>
            <button
              type="button"
              onClick={() => this.setState((state) => ({ failed: false, retryKey: state.retryKey + 1 }))}
              className="mt-4 rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass"
            >
              Retry
            </button>
          </div>
        </div>
      )
    }

    return <div key={this.state.retryKey} className="contents">{this.props.children}</div>
  }
}

