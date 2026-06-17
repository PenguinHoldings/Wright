/**
 * ChatStep — one row in the agent transcript. A single tool call rendered Claude-Code
 * style: status pill, monospace tool name, one-line summary, expandable args + result.
 * Animates in on mount so a stream of steps reads "live" even when applied in batch.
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
  queued: 'bg-wright-gray/40',
  running: 'bg-wright-accent animate-pulse',
  done: 'bg-emerald-400/80',
  error: 'bg-red-400',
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
    <div className="wright-step-in w-full overflow-hidden rounded-lg border border-wright-border bg-wright-surface/40">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-wright-surface/70"
      >
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[step.status]}`} />
        <code className="shrink-0 font-mono text-[11px] text-wright-accent">{step.toolName}</code>
        <span className="min-w-0 flex-1 truncate text-[12px] text-wright-white/80">{summary}</span>
        {duration && step.status === 'done' && (
          <span className="shrink-0 font-mono text-[10px] text-wright-gray">{duration}</span>
        )}
        {step.status !== 'done' && (
          <span className="shrink-0 text-[10px] uppercase tracking-wider text-wright-gray">
            {STATUS_LABEL[step.status]}
          </span>
        )}
      </button>

      {open && (
        <div className="border-t border-wright-border bg-wright-black/40 px-3 py-2.5 font-mono text-[10.5px] leading-relaxed text-wright-white/70">
          {step.detail && step.detail.includes('\n') && (
            <>
              <div className="mb-1.5 text-wright-gray">result</div>
              <div className="mb-2 text-wright-white/85"><Markdown text={step.detail} /></div>
            </>
          )}
          <div className="mb-1.5 text-wright-gray">args</div>
          <pre className="whitespace-pre-wrap break-all">{JSON.stringify(step.args, null, 2)}</pre>
          {step.error && (
            <>
              <div className="mb-1.5 mt-2 text-red-300/80">error</div>
              <div className="text-red-300/90">{step.error}</div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
