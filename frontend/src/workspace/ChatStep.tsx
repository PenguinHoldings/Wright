/**
 * ChatStep — one row in the agent transcript. A single tool call rendered Cursor/Claude
 * style: status dot, quiet tool name, one-line summary, expandable args + result.
 *
 * Presentation rules (demo-overhaul Phase 1): no timings (this is a design tool, not CI),
 * failed attempts render QUIET (mute, not alarm-red — the agent routinely retries and the
 * red belongs to unresolved outcomes, not intermediate steps), and scheme results
 * (furnish_room / design_apartment) render as a room card, one line per room.
 */
import { useState } from 'react'
import Markdown from './Markdown'

export type StepStatus = 'queued' | 'running' | 'done' | 'error'

export interface ChatStepData {
  id: string
  toolName: string
  args: Record<string, unknown>
  status: StepStatus
  detail?: string
  error?: string
  startedAt?: number
  finishedAt?: number
}

const STATUS_DOT: Record<StepStatus, string> = {
  queued: 'bg-mute/40',
  running: 'bg-brass animate-pulse',
  done: 'bg-emerald-500/70',
  error: 'bg-mute/50',
}

const STATUS_LABEL: Record<StepStatus, string> = {
  queued: 'queued',
  running: 'running',
  done: 'done',
  error: 'skipped',
}

const SCHEME_TOOLS = new Set(['furnish_room', 'design_apartment'])

/** Human-friendly summary if the dispatcher didn't supply a `detail`. */
function fallbackSummary(_toolName: string, args: Record<string, unknown>): string {
  const first = Object.entries(args)[0]
  if (!first) return ''
  const [k, v] = first
  if (v && typeof v === 'object') {
    const obj = v as Record<string, unknown>
    if ('name' in obj) return String(obj.name)
  }
  return `${k}=${String(v)}`
}

/** Scheme card: one line per room ("Living Room — 7 pieces: …"), room name emphasised. */
function SchemeCard({ step, onToggle }: { step: ChatStepData; onToggle: () => void }) {
  const lines = (step.detail ?? '').split('\n').filter(Boolean)
  return (
    <button onClick={onToggle} className="step-in block w-full rounded-md px-2 py-1 text-left transition-colors hover:bg-inset">
      {lines.map((line, i) => {
        const dash = line.indexOf(' — ')
        const head = dash > 0 ? line.slice(0, dash) : null
        const rest = dash > 0 ? line.slice(dash + 3) : line
        return (
          <div key={i} className="flex items-baseline gap-2 py-[3px]">
            <span className="h-1.5 w-1.5 shrink-0 translate-y-[-1px] rounded-full bg-emerald-500/70" />
            {head && <span className="shrink-0 text-[12px] font-medium text-ink">{head}</span>}
            <span className="min-w-0 flex-1 truncate text-[12px] text-mute">{rest}</span>
          </div>
        )
      })}
    </button>
  )
}

export default function ChatStep({ step }: { step: ChatStepData }) {
  const [open, setOpen] = useState(false)
  const summary = step.detail ?? fallbackSummary(step.toolName, step.args)
  const scheme = SCHEME_TOOLS.has(step.toolName) && step.status === 'done' && !!step.detail
  const quiet = step.status === 'error'

  return (
    <div className="step-in w-full">
      {scheme ? (
        <SchemeCard step={step} onToggle={() => setOpen((o) => !o)} />
      ) : (
        <button
          onClick={() => setOpen((o) => !o)}
          className="group flex w-full items-center gap-2.5 rounded-md px-2 py-[5px] text-left transition-colors hover:bg-inset"
        >
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[step.status]}`} />
          <span className={`shrink-0 text-[11.5px] font-medium ${quiet ? 'text-mute' : 'text-ink-soft'}`}>
            {step.toolName.replace(/_/g, ' ')}
          </span>
          <span className={`min-w-0 flex-1 truncate text-[12px] transition-colors group-hover:text-ink-soft ${quiet ? 'text-mute/70' : 'text-mute'}`}>
            {quiet ? '' : summary}
          </span>
          {step.status !== 'done' && (
            <span className="shrink-0 text-[10px] text-mute">{STATUS_LABEL[step.status]}</span>
          )}
        </button>
      )}

      {open && (
        <div className="mx-2 my-1 rounded-lg border border-hairline bg-inset px-3 py-2.5 font-data text-[10.5px] leading-relaxed text-ink-soft">
          {step.detail && step.detail.includes('\n') && (
            <>
              <div className="mb-1.5 text-mute">result</div>
              <div className="mb-2"><Markdown text={step.detail} /></div>
            </>
          )}
          <div className="mb-1.5 text-mute">args</div>
          <pre className="whitespace-pre-wrap break-all">{JSON.stringify(step.args, null, 2)}</pre>
          {step.error && (
            <>
              <div className="mb-1.5 mt-2 text-mute">why it was skipped</div>
              <div>{step.error}</div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
