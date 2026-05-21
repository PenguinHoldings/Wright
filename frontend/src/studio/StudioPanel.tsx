/**
 * StudioPanel — the active Style Profile, shown at the top of the workspace's left panel
 * (main.tex §2: "On the left, a chat input and the active Style Profile"). The full
 * spatial mood board is a future build; v1 surfaces and switches hand-authored profiles.
 */
import { useStyleProfile } from './style-profile'

export default function StudioPanel() {
  const { profiles, activeId, setActive, active } = useStyleProfile()
  const profile = active()

  return (
    <div className="border-b border-wright-border px-5 py-4">
      <div className="mb-3 flex items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-widest text-wright-gray">Style Profile</span>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        {profiles.map((p) => (
          <button
            key={p.id}
            onClick={() => setActive(p.id)}
            className={`rounded-full px-3 py-1 text-xs transition-colors ${
              p.id === activeId
                ? 'bg-wright-accent text-wright-black'
                : 'border border-wright-border text-wright-gray hover:border-wright-accent hover:text-wright-white'
            }`}
          >
            {p.name}
          </button>
        ))}
      </div>

      {profile && (
        <p className="text-xs leading-relaxed text-wright-gray">{profile.description}</p>
      )}
    </div>
  )
}
