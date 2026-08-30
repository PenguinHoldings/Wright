'use client'

import { useEffect, useRef, useState } from 'react'
import { Send, Sparkles, Square } from 'lucide-react'
import { buildWaypoints } from '@/lib/spatial'
import { useScene } from '@pascal-app/core'
import { useExperiment } from './experiment-context'
import { currentExperimentScene, dispatchTools, type ToolCall } from '@/lib/wright-tools'
import { billFor, sceneSummary } from '@/lib/wright-scene'

type ChatMessage = { id: string; role: 'user' | 'assistant'; text: string; tools?: { name: string; ok: boolean; detail: string }[] }
type ResolverMessage =
  | { role: 'user' | 'assistant'; content: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }
  | { role: 'tool'; tool_call_id: string; content: string }
type PendingQuestion = { question: string; options: string[]; key?: string } | null

const CHAT_KEY = 'wright.pascal.chat.v1'
const FIXTURE_CHAT_KEY = 'wright.pascal.fixture.chat.v1'
const OPENROUTER_MODEL = process.env.NEXT_PUBLIC_OPENROUTER_MODEL || 'openai/gpt-5.6-luna'
const newId = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
const isFixture = () => new URLSearchParams(window.location.search).get('fixture') === '1'
const chatKey = () => isFixture() ? FIXTURE_CHAT_KEY : CHAT_KEY
const chatStorage = () => isFixture() ? sessionStorage : localStorage

function loadHistory(): ChatMessage[] {
  try {
    const value = JSON.parse(chatStorage().getItem(chatKey()) ?? '[]')
    return Array.isArray(value) ? value : []
  } catch { return [] }
}

async function streamRound(messages: ResolverMessage[], payload: Record<string, unknown>, handlers: {
  tool: (call: ToolCall) => void
  delta: (text: string) => void
  message: (text: string) => void
  reasoning: (text: string) => void
}, signal: AbortSignal): Promise<void> {
  const response = await fetch('/api/chat/stream', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({ messages, profile_id: localStorage.getItem('wright.pascal.profile') || 'japandi', provider: 'openrouter', model: OPENROUTER_MODEL, ...payload }),
  })
  if (!response.ok || !response.body) throw new Error((await response.json().catch(() => null))?.detail ?? `chat returned ${response.status}`)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const frames = buffer.split('\n\n')
    buffer = frames.pop() ?? ''
    for (const frame of frames) {
      const data = frame.split('\n').find((line) => line.startsWith('data:'))?.slice(5).trim()
      if (!data) continue
      const event = JSON.parse(data) as { type: string; name?: string; arguments?: Record<string, unknown>; text?: string; detail?: string }
      if (event.type === 'tool_call' && event.name) handlers.tool({ name: event.name, arguments: event.arguments ?? {} })
      else if (event.type === 'message_delta' && event.text) handlers.delta(event.text)
      else if (event.type === 'message' && event.text) handlers.message(event.text)
      else if (event.type === 'reasoning_delta' && event.text) handlers.reasoning(event.text)
      else if (event.type === 'error') throw new Error(event.detail ?? 'resolver error')
    }
  }
}

export default function ChatPanel() {
  const experiment = useExperiment()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [running, setRunning] = useState(false)
  const [draft, setDraft] = useState('')
  const [reasoning, setReasoning] = useState('')
  const [question, setQuestion] = useState<PendingQuestion>(null)
  const abortRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setMessages(loadHistory()) }, [])
  useEffect(() => { if (messages.length) chatStorage().setItem(chatKey(), JSON.stringify(messages.slice(-80))) }, [messages])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, draft, reasoning, question])

  const send = async (text: string) => {
    const clean = text.trim()
    if (!clean || running) return
    setInput(''); setQuestion(null); setRunning(true); setDraft(''); setReasoning('')
    const user: ChatMessage = { id: newId(), role: 'user', text: clean }
    const visible = [...messages, user]
    setMessages(visible)
    const history: ResolverMessage[] = visible.map((message) => ({ role: message.role, content: message.text }))
    abortRef.current = new AbortController()
    try {
      for (let round = 0; round < 24; round += 1) {
        const calls: { id: string; call: ToolCall; result: ReturnType<typeof dispatchTools>[number] }[] = []
        let answer = ''
        let asked: PendingQuestion = null
        const liveScene = currentExperimentScene()
        const temporal = useScene.temporal.getState()
        await streamRound(history, {
          scene: sceneSummary(liveScene),
          waypoints: buildWaypoints(liveScene),
          recent_edits: [], selection_item_ids: [],
          can_undo: temporal.pastStates.length > 0, can_redo: temporal.futureStates.length > 0,
          reference_matches: experiment.references.filter((card) => card.pinned).map((card) => `Pinned visual reference: ${card.label} (${card.url})`),
          confirmed_decisions: JSON.parse(localStorage.getItem('wright.pascal.decisions') ?? '[]'),
          attached_ref_urls: experiment.references.filter((card) => card.pinned).map((card) => card.url).filter((url) => /^https?:/.test(url)),
          bill_egp: Math.round(billFor(liveScene).total), budget_egp: experiment.budget,
        }, {
          tool: (call) => {
            const id = `call_${newId()}`
            if (call.name === 'ask_user') {
              const args = call.arguments
              asked = {
                question: String(args.question ?? 'Which direction should I use?'),
                options: Array.isArray(args.options) ? args.options.map((option) => typeof option === 'string' ? option : String((option as { label?: string }).label ?? option)).slice(0, 4) : [],
                key: typeof args.key === 'string' ? args.key : undefined,
              }
              calls.push({ id, call, result: { tool: call.name, ok: true, detail: 'waiting for the user' } })
              return
            }
            const result = dispatchTools([call], {
              onRender: () => experiment.requestCapture(true),
              onLook: () => experiment.setStage('viewport'),
              onBudget: experiment.setBudget,
            })[0] ?? { tool: call.name, ok: false, detail: 'tool returned no result' }
            calls.push({ id, call, result })
          },
          delta: (textDelta) => { answer += textDelta; setDraft(answer) },
          message: (text) => { answer = text; setDraft(answer) },
          reasoning: (textDelta) => setReasoning((current) => `${current}${textDelta}`.slice(-320)),
        }, abortRef.current.signal)
        if (asked) {
          setQuestion(asked)
          const prompt = asked as { question: string }
          setMessages((current) => [...current, { id: newId(), role: 'assistant', text: prompt.question }])
          setDraft(''); return
        }
        if (!calls.length) {
          const finalText = answer.trim() || 'Done.'
          setMessages((current) => [...current, { id: newId(), role: 'assistant', text: finalText }])
          setDraft(''); return
        }
        history.push({
          role: 'assistant', content: answer || null,
          tool_calls: calls.map(({ id, call }) => ({ id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments) } })),
        })
        for (const entry of calls) history.push({ role: 'tool', tool_call_id: entry.id, content: JSON.stringify(entry.result) })
        setMessages((current) => [...current, {
          id: newId(), role: 'assistant', text: answer.trim(),
          tools: calls.map(({ call, result }) => ({ name: call.name, ok: result.ok, detail: result.detail ?? result.error ?? '' })),
        }])
        setDraft(''); setReasoning('')
      }
      throw new Error('The edit loop reached its 24-round safety limit.')
    } catch (error) {
      setMessages((current) => [...current, { id: newId(), role: 'assistant', text: error instanceof Error ? error.message : String(error) }])
      setDraft('')
    } finally {
      setRunning(false); setReasoning(''); abortRef.current = null
    }
  }

  const answerQuestion = (option: string) => {
    const decisions = JSON.parse(localStorage.getItem('wright.pascal.decisions') ?? '[]') as string[]
    const key = question?.key ?? 'design_direction'
    localStorage.setItem('wright.pascal.decisions', JSON.stringify([...decisions, `${key}=${option}`].slice(-24)))
    void send(option)
  }

  return (
    <section className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <header className="border-b border-border px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4" /> Wright AI</div>
        <p className="mt-1 text-[11px] text-muted-foreground">OpenRouter · GPT-5.6 Luna · edits the same Pascal scene you edit by hand.</p>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {!messages.length && <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs leading-5 text-muted-foreground">Try “Place a sofa against the window wall, add warm oak flooring, then add outlets and AC.”</div>}
        {messages.map((message) => (
          <article key={message.id} className={message.role === 'user' ? 'ml-7 rounded-xl bg-primary px-3 py-2 text-xs text-primary-foreground' : 'mr-3 text-xs leading-5'}>
            {message.text && <p className="whitespace-pre-wrap">{message.text}</p>}
            {message.tools?.length ? <div className="mt-2 space-y-1">{message.tools.map((tool, index) => <div key={`${tool.name}-${index}`} className={`rounded-md border px-2 py-1 text-[10px] ${tool.ok ? 'border-emerald-500/20 bg-emerald-500/8 text-emerald-700' : 'border-red-500/20 bg-red-500/8 text-red-600'}`}><span className="font-medium">{tool.name}</span>{tool.detail ? ` · ${tool.detail}` : ''}</div>)}</div> : null}
          </article>
        ))}
        {reasoning && <p className="animate-pulse text-[11px] text-muted-foreground">{reasoning}</p>}
        {draft && <p className="mr-3 whitespace-pre-wrap text-xs leading-5">{draft}</p>}
        {question && <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/8 p-3"><p className="text-xs font-medium">{question.question}</p><div className="flex flex-wrap gap-1.5">{question.options.map((option) => <button key={option} onClick={() => answerQuestion(option)} className="rounded-full border border-border bg-background px-2.5 py-1 text-[11px] hover:bg-muted">{option}</button>)}</div></div>}
        <div ref={endRef} />
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void send(input) }} className="border-t border-border p-3">
        <div className="flex items-end gap-2 rounded-xl border border-border bg-muted/30 p-2">
          <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(input) } }} rows={2} placeholder="Describe an edit…" className="min-h-10 flex-1 resize-none bg-transparent text-xs outline-none placeholder:text-muted-foreground" />
          <button type={running ? 'button' : 'submit'} onClick={running ? () => abortRef.current?.abort() : undefined} className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground disabled:opacity-40" disabled={!running && !input.trim()}>{running ? <Square className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}</button>
        </div>
      </form>
    </section>
  )
}
