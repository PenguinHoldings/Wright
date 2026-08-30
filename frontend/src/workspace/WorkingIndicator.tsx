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

/**
 * The same tell, but carrying the model's actual thinking.
 *
 * Only the tail is shown, on one line. Reasoning at high effort runs to hundreds of words and
 * the transcript is not a place to read them — what the wait needs is evidence that something
 * is happening and a hint of what. It disappears the moment the turn produces real output.
 */
export function ThinkingLine({ text }: { text: string }) {
  const tail = text.replace(/\s+/g, ' ').trimEnd().slice(-140)
  return (
    <div className="flex items-start gap-2 px-2 py-1 text-[12.5px] text-mute" aria-live="polite">
      <span className="shrink-0">Thinking</span>
      <span className="min-w-0 flex-1 truncate italic opacity-80" title={tail}>{tail}</span>
    </div>
  )
}
