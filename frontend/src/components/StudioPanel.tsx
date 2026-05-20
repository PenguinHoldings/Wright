import { useEffect } from 'react'
import { useStyleProfile, type StyleProfile } from '../lib/style-profile'

export default function StudioPanel() {
  const { profiles, activeId, setProfiles, setActive } = useStyleProfile()

  useEffect(() => {
    if (profiles.length > 0) return
    fetch('/api/profiles')
      .then((r) => r.json())
      .then(setProfiles)
      .catch(() => {})
  }, [profiles.length, setProfiles])

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-wright-border bg-wright-black">
      <div className="px-6 py-5 border-b border-wright-border">
        <span className="text-xs font-medium uppercase tracking-widest text-wright-gray">
          Style
        </span>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {profiles.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-wright-accent border-t-transparent" />
          </div>
        ) : (
          profiles.map((p) => (
            <ProfileCard
              key={p.id}
              profile={p}
              active={p.id === activeId}
              onSelect={() => setActive(p.id)}
            />
          ))
        )}
      </div>
    </aside>
  )
}

function ProfileCard({
  profile,
  active,
  onSelect,
}: {
  profile: StyleProfile
  active: boolean
  onSelect: () => void
}) {
  return (
    <button
      onClick={onSelect}
      className={`w-full rounded-xl p-4 text-left transition-all ${
        active
          ? 'bg-wright-surface ring-1 ring-wright-accent'
          : 'bg-wright-surface/30 ring-1 ring-transparent hover:bg-wright-surface/60 hover:ring-wright-border'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-wright-white">{profile.name}</span>
        {active && (
          <span className="h-1.5 w-1.5 rounded-full bg-wright-accent" />
        )}
      </div>

      <p className="mt-1.5 text-xs leading-relaxed text-wright-gray">
        {profile.description}
      </p>

      {profile.mood_keywords?.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {profile.mood_keywords.slice(0, 4).map((kw) => (
            <span
              key={kw}
              className="rounded px-1.5 py-0.5 text-[10px] text-wright-gray ring-1 ring-wright-border"
            >
              {kw}
            </span>
          ))}
        </div>
      )}
    </button>
  )
}
