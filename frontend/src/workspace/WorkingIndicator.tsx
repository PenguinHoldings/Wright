/**
 * WorkingIndicator — Wright's "thinking" tell. Three quiet dots and one word; the
 * transcript stays calm while the agent works.
 */
export default function WorkingIndicator({ label = 'Working' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 px-2 py-1 text-[12.5px] text-mute" aria-live="polite">
      <span>{label}</span>
      <span className="flex gap-0.5">
        {[0, 1, 2].map((i) => (
          <span key={i} className="working-dot h-1 w-1 rounded-full bg-mute" />
        ))}
      </span>
    </div>
  )
}
