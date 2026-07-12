/**
 * QuestionCard (W3.3) — one visual question from the agent, answered by a click. Options
 * render as what they are: a library reference's actual image, a colour/texture swatch, an
 * asset tile, or a plain text chip. Once answered the card goes inert: the chosen option
 * keeps full opacity + a gold ring, the rest fade. Every answer writes to the
 * confirmed-decisions log before the agentic loop resumes.
 */
import { useLibrary } from '../refs/library'
import { getAsset } from '../scene/asset-catalog'

export interface QuestionOption {
  label: string
  kind: 'reference' | 'swatch' | 'asset' | 'text'
  ref_id?: string
  hex?: string
  texture?: string
  asset_key?: string
}

export interface QuestionData {
  id: string
  question: string
  target?: string
  options: QuestionOption[]
  /** The chosen label once answered; the card is inert from then on. */
  answer?: string
}

export interface Answer {
  label: string
  refId?: string
  /** True when the question was bypassed (new message typed / unmount) — don't log a decision. */
  cancelled?: boolean
}

export default function QuestionCard({ data, onAnswer }: { data: QuestionData; onAnswer: (a: Answer) => void }) {
  const cards = useLibrary((s) => s.cards)
  const answered = data.answer != null

  const pick = (opt: QuestionOption) => {
    if (answered) return
    onAnswer({ label: opt.label, refId: opt.ref_id })
  }

  return (
    <div className="rounded-xl border border-hairline bg-panel px-3.5 py-3">
      <p className="mb-2.5 text-[13px] leading-snug text-ink">{data.question}</p>
      <div className="flex flex-wrap gap-2">
        {data.options.map((opt) => {
          const chosen = answered && data.answer === opt.label
          const faded = answered && !chosen
          const base = `text-left transition-all ${faded ? 'opacity-35' : ''} ${
            chosen ? 'ring-2 ring-gold' : answered ? '' : 'hover:ring-1 hover:ring-gold/70'
          }`
          if (opt.kind === 'reference') {
            const card = cards.find((c) => c.id === opt.ref_id)
            return (
              <button key={opt.label} onClick={() => pick(opt)} disabled={answered} className={`${base} w-[136px] overflow-hidden rounded-lg border border-hairline bg-inset`}>
                <div className="aspect-[16/10] w-full overflow-hidden">
                  {card && <img src={card.src} alt={opt.label} className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} />}
                </div>
                <div className="truncate px-2 py-1.5 text-[10.5px] text-ink-soft">{opt.label}</div>
              </button>
            )
          }
          if (opt.kind === 'swatch') {
            return (
              <button key={opt.label} onClick={() => pick(opt)} disabled={answered} className={`${base} w-[96px] overflow-hidden rounded-lg border border-hairline bg-inset`}>
                <div className="h-[72px] w-full" style={{ background: opt.hex ?? '#777' }} />
                <div className="truncate px-2 py-1.5 text-[10.5px] text-ink-soft">{opt.label}</div>
              </button>
            )
          }
          if (opt.kind === 'asset') {
            const asset = opt.asset_key ? getAsset(opt.asset_key) : undefined
            return (
              <button key={opt.label} onClick={() => pick(opt)} disabled={answered} className={`${base} w-[136px] overflow-hidden rounded-lg border border-hairline bg-inset`}>
                <div className="relative aspect-[16/10] w-full">
                  <img src={`/thumbs/${opt.asset_key}.jpg`} alt="" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none' }} />
                  <span className="absolute inset-0 grid place-items-center px-2 text-center text-[10px] text-mute">
                    {asset?.name ?? opt.asset_key}
                  </span>
                </div>
                <div className="truncate px-2 py-1.5 text-[10.5px] text-ink-soft">{opt.label}</div>
              </button>
            )
          }
          return (
            <button key={opt.label} onClick={() => pick(opt)} disabled={answered} className={`${base} rounded-full border border-hairline px-3 py-1.5 text-[12px] ${chosen ? 'border-transparent text-ink' : 'text-ink-soft hover:text-ink'}`}>
              {opt.label}
            </button>
          )
        })}
      </div>
      {!answered && (
        <button
          onClick={() => onAnswer({ label: "designer's choice — use confirmed preferences" })}
          className="mt-2.5 text-[11.5px] text-mute transition-colors hover:text-brass"
        >
          You pick →
        </button>
      )}
    </div>
  )
}
