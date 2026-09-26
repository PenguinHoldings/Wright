'use client'

import { ArrowUp, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { httpRespond, runAgent, type AgentResult, type ChatMessage } from '@/lib/agent'
import { useDesign } from '@/lib/design-store'
import { track } from '@/lib/analytics'

interface Turn { user: string; result?: AgentResult; error?: string }

/** "Ask for any change…" — the agent proposes, the 3D previews, the person keeps or undoes. */
export default function Composer({ focus, variant }: { focus?: string; variant: 'bar' | 'panel' }) {
  const design = useDesign((s) => s.design)
  const propose = useDesign((s) => s.propose)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [turns, setTurns] = useState<Turn[]>([])
  const [history, setHistory] = useState<ChatMessage[]>([])

  const send = async (value: string) => {
    const t = value.trim()
    if (!t || !design || busy) return
    setBusy(true)
    setText('')
    setTurns((ts) => [...ts, { user: t }])
    try {
      const r = await runAgent({ text: t, design, history: history.slice(-12), respond: httpRespond, focus })
      setHistory(r.messages)
      track('agent_turn', { changed: r.changed, rounds: r.rounds, tools: r.actions.map((a) => a.name).join(','), failed: r.actions.filter((a) => !a.ok).length })
      if (r.changed) propose(r.design, r.reply)
      setTurns((ts) => ts.map((x, i) => (i === ts.length - 1 ? { ...x, result: r } : x)))
    } catch (err) {
      setTurns((ts) => ts.map((x, i) => (i === ts.length - 1 ? { ...x, error: (err as Error).message } : x)))
    } finally {
      setBusy(false)
    }
  }

  const last = turns[turns.length - 1]
  const form = (
    <form onSubmit={(e) => { e.preventDefault(); void send(text) }} className="flex items-center gap-2 rounded-2xl bg-panel px-3.5 py-2 shadow-[0_2px_16px_rgba(28,27,25,0.08)] ring-1 ring-hairline focus-within:ring-ink/30">
      <input
        data-testid="composer-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Ask for any change…"
        aria-label="Ask for any change"
        className="h-8 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-mute"
      />
      <button data-testid="composer-send" type="submit" disabled={!text.trim() || busy} aria-label="Send" className="grid h-8 w-8 flex-none place-items-center rounded-full bg-ink text-panel disabled:opacity-30">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
      </button>
    </form>
  )

  const reply = (t: Turn) => t.error ?? t.result?.reply
  const extras = (t: Turn) => (
    <>
      {t.result?.question && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {t.result.question.choices.map((c) => <button key={c} onClick={() => void send(c)} className="rounded-full bg-inset px-3 py-1.5 text-[12.5px]">{c}</button>)}
        </div>
      )}
      {t.result?.recommendations && (
        <ul className="mt-2 space-y-1.5">
          {t.result.recommendations.map((r) => (
            <li key={r.look_id} className="text-[12.5px]">
              <button onClick={() => useDesign.getState().setLook(r.look_id)} className="font-medium underline decoration-hairline underline-offset-2">{r.name}</button>
              <span className="text-mute"> — {r.reason}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )

  if (variant === 'bar') {
    return (
      <div className="space-y-2">
        {last && (last.result || last.error) && !useDesign.getState().preview && (
          <div data-testid="composer-reply" className="sheet-in rounded-2xl bg-panel/95 px-3.5 py-2.5 text-[13px] leading-5 shadow-sm backdrop-blur">
            {reply(last)}
            {extras(last)}
          </div>
        )}
        {form}
      </div>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-3 overflow-y-auto py-2">
        {turns.length === 0 && (
          <p className="text-[12.5px] leading-5 text-mute">Try “make the reception floor warmer”, “cheaper bedrooms, keep the reception” or “fit it into 3 million”. Or <Link href="/book" className="underline">open the Design Book</Link>.</p>
        )}
        {turns.map((t, i) => (
          <div key={i} className="space-y-1.5">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-inset px-3 py-2 text-[13px]">{t.user}</p>
            {(t.result || t.error) && <div data-testid="composer-reply" className="max-w-[92%] text-[13px] leading-5 text-ink-soft">{reply(t)}{extras(t)}</div>}
          </div>
        ))}
      </div>
      {form}
    </div>
  )
}
