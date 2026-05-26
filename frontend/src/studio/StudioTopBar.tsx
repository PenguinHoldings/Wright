/**
 * Studio top bar — restrained to the point of disappearing. Wright wordmark, breadcrumb,
 * two right-side actions. No tabs, no segmented controls, no boxes. The canvas is the
 * product; chrome stays out of its way. Curation lives inside Cmd+K, not in a tab.
 */
import { useEffect, useState } from 'react'
import { useView } from '../app-view'
import SearchModal from './SearchModal'

export default function StudioTopBar() {
  const setView = useView((s) => s.setView)
  const [searchOpen, setSearchOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(true)
      }
      if (e.key === 'Escape') setSearchOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <header className="relative z-30 flex items-center justify-between border-b border-wright-border/60 bg-wright-black/85 px-8 py-3.5 backdrop-blur">
        {/* Left — wordmark */}
        <div className="flex items-baseline gap-5">
          <span className="font-display text-[19px] tracking-tight text-wright-white" style={{ fontVariationSettings: '"opsz" 24, "wght" 460' }}>
            Wright
          </span>
        </div>

        {/* Center — project breadcrumb (italic editorial) */}
        <div className="absolute left-1/2 -translate-x-1/2">
          <span className="font-display text-[12.5px] italic text-wright-mute" style={{ fontVariationSettings: '"opsz" 14, "wght" 360' }}>
            Studio Bracq <span className="mx-2 text-wright-border">·</span> Living room, Antwerp
          </span>
        </div>

        {/* Right — actions as text links */}
        <div className="flex items-center gap-6 text-[12.5px]">
          <button
            onClick={() => setSearchOpen(true)}
            className="group flex items-center gap-1.5 text-wright-mute transition-colors hover:text-wright-white"
          >
            <span className="font-display" style={{ fontVariationSettings: '"opsz" 14, "wght" 380' }}>Search</span>
            <kbd className="font-mono text-[10px] text-wright-gray/70 transition-colors group-hover:text-wright-mute">⌘K</kbd>
          </button>
          <button
            onClick={() => setView('workspace')}
            className="group flex items-center gap-1.5 text-wright-white transition-colors hover:text-wright-accent"
          >
            <span className="font-display" style={{ fontVariationSettings: '"opsz" 14, "wght" 420' }}>Open in Workspace</span>
            <span className="text-wright-accent transition-transform group-hover:translate-x-0.5">→</span>
          </button>
        </div>
      </header>

      {searchOpen && <SearchModal onClose={() => setSearchOpen(false)} />}
    </>
  )
}
