/**
 * ChatStep — one row in the agent transcript. A single tool call rendered Cursor/Claude
 * style: status dot, quiet tool name, one-line summary, expandable args + result.
 */
import { useState, useMemo } from 'react'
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
  error: 'bg-red-500',
}

const STATUS_LABEL: Record<StepStatus, string> = {
  queued: 'queued',
  running: 'running',
  done: 'done',
  error: 'failed',
}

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

export default function ChatStep({ step }: { step: ChatStepData }) {
  const [open, setOpen] = useState(false)
  const summary = step.detail ?? fallbackSummary(step.toolName, step.args)
  const duration = useMemo(() => {
    if (!step.startedAt || !step.finishedAt) return null
    const ms = step.finishedAt - step.startedAt
    return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`
  }, [step.startedAt, step.finishedAt])

  return (
    <div className="step-in w-full">
      <button
        onClick={() => setOpen((o) => !o)}
        className="group flex w-full items-center gap-2.5 rounded-md px-2 py-[5px] text-left transition-colors hover:bg-inset"
      >
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[step.status]}`} />
        <span className="shrink-0 text-[11.5px] font-medium text-ink-soft">{step.toolName.replace(/_/g, ' ')}</span>
        <span className="min-w-0 flex-1 truncate text-[12px] text-mute transition-colors group-hover:text-ink-soft">{summary}</span>
        {duration && step.status === 'done' && (
          <span className="shrink-0 font-data text-[10px] text-mute">{duration}</span>
        )}
        {step.status !== 'done' && (
          <span className="shrink-0 text-[10px] text-mute">{STATUS_LABEL[step.status]}</span>
        )}
      </button>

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
              <div className="mb-1.5 mt-2 text-red-600">error</div>
              <div className="text-red-600">{step.error}</div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
