/**
 * ChatPanel — the directive surface. The designer describes a change; the Resolver returns
 * typed tool calls; the Mutator applies them to the scene. Tool calls are dispatched one at
 * a time with a small stagger so the transcript reads "live", Claude-Code style — even when
 * the backend returns the whole batch at once.
 */
import { useState, useRef, useEffect, useCallback } from 'react'
import ChatStep, { type ChatStepData, type StepStatus } from './ChatStep'
import Markdown from './Markdown'
import HammerLoader, { HammerMark } from './HammerLoader'
import { sendChatStream, renderScene, type Provider, type ToolCall, type ResolverMessage } from '../resolver/client'
import { dispatch, type DispatchResult } from '../scene/mutators'
import { useUndoStack } from '../scene/undo-stack'
import { useStyleProfile } from '../studio/style-profile'

type Block =
  | { kind: 'thought'; id: string; text: string }   // legacy canned chips (old persisted msgs only)
  | { kind: 'text'; id: string; text: string }       // the agent's own streamed narration
  | { kind: 'step'; id: string; data: ChatStepData }
  | { kind: 'render'; id: string; url: string }
  | { kind: 'note'; id: string; text: string }   // read-only output surfaced as a visible card (describe_scene)

interface ChatMsg {
  id: string
  role: 'user' | 'assistant'
  content: string | null
  blocks: Block[]
  loading?: boolean
  error?: string
}

const PROVIDERS: { value: Provider; label: string }[] = [
  { value: 'openrouter', label: 'OpenRouter' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'gemini', label: 'Gemini' },

]

// OpenRouter model options for live A/B testing — current (June 2026) fast, tool-use-capable
// instruct models (reasoning models are a poor fit here: the leverage is the tool surface, not
// the model's chain-of-thought, so e.g. Qwen 3.6's mandatory CoT and DeepSeek V4 Pro are
// excluded). The picker overrides OPENROUTER_MODEL per request. IDs verified on openrouter.ai.
const DEFAULT_MODEL = 'deepseek/deepseek-v4-flash'
const MODELS: { value: string; label: string }[] = [
  { value: 'deepseek/deepseek-v4-flash', label: 'DeepSeek V4 Flash' },   // default — fast, ~free
  { value: 'openai/gpt-5.4-nano', label: 'GPT-5.4 nano' },               // demo: fast, stronger tool-use
  { value: 'anthropic/claude-haiku-4.5', label: 'Claude Haiku 4.5' },    // demo: strongest tool-use
]
const MODEL_KEY = 'wright.model'

const HISTORY_KEY = 'wright.chat.v1'

// Agentic loop limits. The model gets to see its tool results and self-correct on error,
// capped so a stubborn miss can't spin. The scene snapshot carries state, so we only resend a
// short window of prior turns (older intent is already baked into the scene).
// A normal turn now uses 2 rounds (act, then a text-only confirmation round); leave headroom
// for one error-driven self-correction round on top of that.
const MAX_ITERS = 4
const HISTORY_TURNS = 16

/** Collapse a finished assistant turn into a faithful one-line narrative for cross-turn
 *  memory — its narration plus what each tool actually did, in order. This is what lets the
 *  model resolve "the one I just added", "bring it back", "undo that" reliably without
 *  resending the verbose tool-call/result pairs (those only live inside the in-flight loop). */
function assistantSummary(m: ChatMsg): string {
  const parts: string[] = []
  for (const b of m.blocks) {
    if (b.kind === 'text' || b.kind === 'note' || b.kind === 'thought') {
      if (b.text.trim()) parts.push(b.text.trim())
    } else if (b.kind === 'step') {
      const s = b.data
      parts.push(s.status === 'error' ? `[${s.toolName} failed: ${s.error ?? 'error'}]` : `[${s.toolName}: ${s.detail ?? 'done'}]`)
    } else if (b.kind === 'render') {
      parts.push('[rendered the view]')
    }
  }
  if (!parts.length && m.content) parts.push(m.content)  // fallback for old persisted msgs
  return parts.join(' ').trim() || 'Done.'
}

/** Build the bounded cross-turn history sent with a new turn. */
function buildBaseHistory(messages: ChatMsg[]): ResolverMessage[] {
  return messages
    .filter((m) => !m.loading)
    .slice(-HISTORY_TURNS)
    .map((m): ResolverMessage =>
      m.role === 'user'
        ? { role: 'user', content: m.content ?? '' }
        : { role: 'assistant', content: assistantSummary(m) },
    )
}

/** Strip volatile fields so a reload never resurrects a stuck "loading" turn. */
function persistableMessages(msgs: ChatMsg[]): ChatMsg[] {
  return msgs
    .filter((m) => !m.loading)
    .map((m) => ({ ...m, loading: false }))
}

function loadHistory(): ChatMsg[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    // Only accept entries that match the current shape — any old format gets dropped so a
    // map() over a missing `blocks` array can't crash the render and blank the canvas.
    return parsed.filter(
      (m): m is ChatMsg =>
        m && typeof m === 'object' && typeof m.id === 'string' &&
        (m.role === 'user' || m.role === 'assistant') && Array.isArray(m.blocks),
    )
  } catch {
    return []
  }
}

export default function ChatPanel({ onRenderUrl }: { onRenderUrl?: (url: string) => void }) {
  const [messages, setMessages] = useState<ChatMsg[]>(() => loadHistory())
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [provider, setProvider] = useState<Provider>('openrouter')
  const [model, setModel] = useState<string>(() => {
    // Fall back to the default if a previously-stored model is no longer in the list (so a
    // stale id from an earlier build doesn't leave the dropdown blank).
    const stored = localStorage.getItem(MODEL_KEY)
    return stored && MODELS.some((m) => m.value === stored) ? stored : DEFAULT_MODEL
  })
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const activeProfileId = useStyleProfile((s) => s.activeId)

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  useEffect(() => {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(persistableMessages(messages))) } catch { /* quota — ignore */ }
  }, [messages])

  useEffect(() => { try { localStorage.setItem(MODEL_KEY, model) } catch { /* ignore */ } }, [model])

  const clearSession = useCallback(() => {
    setMessages([])
    try { localStorage.removeItem(HISTORY_KEY) } catch { /* ignore */ }
  }, [])

  const updateAssistant = useCallback((id: string, patch: (m: ChatMsg) => ChatMsg) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? patch(m) : m)))
  }, [])

  const appendBlock = useCallback((id: string, block: Block) => {
    updateAssistant(id, (m) => ({ ...m, blocks: [...m.blocks, block] }))
  }, [updateAssistant])

  /** Stream a chunk of the agent's narration into the transcript: extend the trailing text
   *  block if the last thing it did was talk, else start a new one — so prose interleaves with
   *  tool steps in arrival order (a tool call "closes" the current line; later text opens a new
   *  one). This is what makes the turn read like an agent working, not a list of chips. */
  const appendTextDelta = useCallback((id: string, chunk: string) => {
    updateAssistant(id, (m) => {
      const last = m.blocks[m.blocks.length - 1]
      if (last && last.kind === 'text') {
        const blocks = m.blocks.slice(0, -1).concat({ ...last, text: last.text + chunk })
        return { ...m, loading: false, blocks }
      }
      return { ...m, loading: false, blocks: [...m.blocks, { kind: 'text', id: crypto.randomUUID(), text: chunk }] }
    })
  }, [updateAssistant])

  const patchStep = useCallback((id: string, stepId: string, patch: Partial<ChatStepData>) => {
    updateAssistant(id, (m) => ({
      ...m,
      blocks: m.blocks.map((b) =>
        b.kind === 'step' && b.data.id === stepId ? { ...b, data: { ...b.data, ...patch } } : b,
      ),
    }))
  }, [updateAssistant])

  /** Render request inline — both shows in the chat AND lifts to the right-side overlay. */
  const handleRender = useCallback(async (assistantId: string, viewWaypoint?: string | null): Promise<string | null> => {
    try {
      const url = await renderScene(useStyleProfile.getState().activeId, viewWaypoint)
      onRenderUrl?.(url)
      appendBlock(assistantId, { kind: 'render', id: crypto.randomUUID(), url })
      return url
    } catch {
      return null
    }
  }, [onRenderUrl, appendBlock])

  /** Apply one tool call as it streams in: running step → dispatch → outcome. The agent's own
   *  streamed narration (not a canned chip) is what precedes the step now.
   *  Returns the dispatch result so the agentic loop can feed it back to the model. */
  const runToolCall = useCallback((assistantId: string, call: ToolCall): DispatchResult => {
    const stepId = crypto.randomUUID()
    appendBlock(assistantId, {
      kind: 'step',
      id: stepId,
      data: { id: stepId, toolName: call.name, args: call.arguments ?? {}, status: 'running', startedAt: Date.now() },
    })

    const [result] = dispatch([call], (vw) => { void handleRender(assistantId, vw) })
    const status: StepStatus = result.ok ? 'done' : 'error'
    patchStep(assistantId, stepId, { status, detail: result.detail, error: result.error, finishedAt: Date.now() })

    // describe_scene is read-only introspection — its output IS the answer to the user, so
    // surface it as a visible card instead of leaving it inside the collapsed step expander.
    if (call.name === 'describe_scene' && result.ok && result.detail) {
      appendBlock(assistantId, { kind: 'note', id: crypto.randomUUID(), text: result.detail })
    }
    return result
  }, [appendBlock, patchStep, handleRender])

  const handleSubmit = useCallback(async () => {
    const text = input.trim()
    if (!text || loading) return

    const userMsg: ChatMsg = { id: crypto.randomUUID(), role: 'user', content: text, blocks: [] }
    const replyId = crypto.randomUUID()
    setMessages((prev) => [...prev, userMsg, { id: replyId, role: 'assistant', content: null, blocks: [], loading: true }])
    setInput('')
    setLoading(true)

    // Working conversation for THIS turn. Starts from the bounded cross-turn history + the new
    // user message; the loop appends the model's tool calls + their results so it can self-
    // correct (sendChatStream also ships the fresh scene snapshot each round).
    const convo: ResolverMessage[] = [...buildBaseHistory(messages), { role: 'user', content: text }]

    // One undo checkpoint per turn (across all loop iterations), opened lazily on the first
    // mutating call. Skipped for undo/redo turns so they operate on the existing stack.
    let began = false
    let isUndoTurn = false

    try {
      for (let iter = 0; iter < MAX_ITERS; iter++) {
        const roundCalls: { id: string; name: string; arguments: Record<string, unknown> }[] = []
        const roundResults: DispatchResult[] = []
        let roundMessage = ''
        let streamError: string | null = null

        await sendChatStream(convo, activeProfileId, provider, {
          onToolCall: (call) => {
            updateAssistant(replyId, (m) => (m.loading ? { ...m, loading: false } : m))
            if (call.name === 'undo' || call.name === 'redo') isUndoTurn = true
            if (!began && !isUndoTurn) { useUndoStack.getState().begin(); began = true }
            const id = `call_${iter}_${roundCalls.length}`
            const result = runToolCall(replyId, call)
            roundCalls.push({ id, name: call.name, arguments: call.arguments ?? {} })
            roundResults.push(result)
          },
          // Stream the agent's narration into the transcript, interleaved with tool steps.
          onMessageDelta: (chunk) => {
            roundMessage += chunk
            appendTextDelta(replyId, chunk)
          },
          onMessage: (msg) => {
            roundMessage = msg
            appendBlock(replyId, { kind: 'text', id: crypto.randomUUID(), text: msg })
          },
          onError: (detail) => { streamError = detail },
        }, model)

        const err: string | null = streamError
        if (err) { updateAssistant(replyId, (m) => ({ ...m, loading: false, error: err })); break }
        if (roundCalls.length === 0) break  // model just talked → turn complete

        // Record this round so a retry iteration can see what was tried and how it landed.
        convo.push({
          role: 'assistant',
          content: roundMessage || null,
          tool_calls: roundCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.arguments) } })),
        })
        roundCalls.forEach((c, i) => {
          const r = roundResults[i]
          convo.push({ role: 'tool', tool_call_id: c.id, content: r.ok ? `ok: ${r.detail ?? 'done'}` : `error: ${r.error ?? 'failed'}` })
        })

        // Don't stop on success: loop once more so the model sees the results and either
        // self-corrects (on error) or emits its closing confirmation line (a text-only round,
        // which exits via the `roundCalls.length === 0` check above). Capped by MAX_ITERS.
      }
      // commit() keeps the step only if the scene actually changed (drops render-only turns).
      if (began) useUndoStack.getState().commit()
      updateAssistant(replyId, (m) => ({ ...m, loading: false }))
    } catch (e) {
      const error = e instanceof Error ? e.message : 'Request failed'
      updateAssistant(replyId, (m) => ({ ...m, loading: false, error }))
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }, [input, loading, messages, activeProfileId, provider, model, updateAssistant, runToolCall])

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSubmit() }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-wright-border px-5 py-3">
        <div className="flex items-baseline gap-3">
          <span className="text-[11px] font-medium uppercase tracking-[0.25em] text-wright-mute">Direct</span>
          {messages.length > 0 && (
            <span className="font-mono text-[10px] text-wright-mute/60">{messages.length} turns</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {messages.length > 0 && (
            <button
              onClick={clearSession}
              className="rounded-lg border border-wright-border bg-wright-surface px-2 py-1 text-[10px] uppercase tracking-wider text-wright-gray outline-none transition-colors hover:border-wright-accent hover:text-wright-white"
              title="Start a new session"
            >New</button>
          )}
          {provider === 'openrouter' && (
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              title="Model (OpenRouter) — A/B latency & tool-use reliability"
              className="rounded-lg border border-wright-border bg-wright-surface px-2 py-1 text-xs text-wright-gray outline-none transition-colors hover:border-wright-accent hover:text-wright-white"
            >
              {MODELS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          )}
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as Provider)}
            className="rounded-lg border border-wright-border bg-wright-surface px-2 py-1 text-xs text-wright-gray outline-none transition-colors hover:border-wright-accent hover:text-wright-white"
          >
            {PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-4 px-6">
            <HammerMark />
            <div className="max-w-[300px] text-center">
              <p className="font-display text-xl leading-snug text-wright-white/85">Describe a change to your space.</p>
              <p className="mt-2 font-display text-sm italic text-wright-mute">"Make the back wall warm terracotta plaster."</p>
            </div>
          </div>
        )}

        {messages.map((msg) => {
          if (msg.role === 'user') {
            // A directive — gold marginal rule + display type, like an editor's margin note.
            return (
              <div key={msg.id} className="flex w-full gap-3">
                <div className="mt-0.5 w-[2px] shrink-0 self-stretch rounded-full bg-wright-accent/60" />
                <p className="font-display text-[15px] leading-snug text-wright-white/95">{msg.content}</p>
              </div>
            )
          }

          // Assistant turn: a signed column — hammer byline + interleaved narration / steps.
          const last = msg.blocks[msg.blocks.length - 1]
          const streamingText = !!msg.loading && last?.kind === 'text'
          const showLoader = !!msg.loading && !streamingText
          return (
            <div key={msg.id} className="flex w-full gap-3">
              <HammerMark className="mt-0.5" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                {msg.error && <p className="text-xs text-red-400">{msg.error}</p>}

                {msg.blocks.map((b, i) => {
                  if (b.kind === 'thought') {
                    return <p key={b.id} className="wright-thought-in pl-1 text-[11.5px] italic text-wright-mute">{b.text}</p>
                  }
                  if (b.kind === 'text') {
                    const live = i === msg.blocks.length - 1 && streamingText
                    return (
                      <div key={b.id} className="wright-text-in max-w-[94%] font-display text-[15px] leading-relaxed text-wright-white/90">
                        {live
                          ? <span className="whitespace-pre-wrap">{b.text}<span className="wright-caret" /></span>
                          : <Markdown text={b.text} />}
                      </div>
                    )
                  }
                  if (b.kind === 'step') {
                    return <ChatStep key={b.id} step={b.data} />
                  }
                  if (b.kind === 'note') {
                    return (
                      <div key={b.id} className="wright-step-in max-w-[96%] rounded-lg border-l-2 border-wright-accent/40 bg-wright-surface/40 px-4 py-3 text-sm text-wright-white/90">
                        <Markdown text={b.text} />
                      </div>
                    )
                  }
                  return (
                    <div key={b.id} className="wright-step-in overflow-hidden rounded-xl ring-1 ring-wright-border">
                      <img src={b.url} alt="AI render" className="w-full object-cover" />
                      <div className="bg-wright-surface px-3 py-2">
                        <span className="text-[10px] uppercase tracking-[0.2em] text-wright-mute">Render</span>
                      </div>
                    </div>
                  )
                })}

                {/* Legacy fallback: messages persisted before narration became `text` blocks. */}
                {msg.content && !msg.blocks.some((b) => b.kind === 'text') && (
                  <div className="max-w-[94%] font-display text-[15px] leading-relaxed text-wright-white/90"><Markdown text={msg.content} /></div>
                )}

                {showLoader && <HammerLoader />}
              </div>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-wright-border px-4 py-4">
        <div className="flex items-end gap-3">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Describe a change…"
            disabled={loading}
            rows={1}
            className="flex-1 resize-none rounded-xl bg-wright-surface px-4 py-3 text-sm text-wright-white placeholder-wright-gray outline-none ring-1 ring-wright-border transition-all focus:ring-wright-accent disabled:opacity-50"
            style={{ maxHeight: '120px' }}
            onInput={(e) => { const t = e.currentTarget; t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 120)}px` }}
          />
          <button
            onClick={handleSubmit}
            disabled={loading || !input.trim()}
            className="shrink-0 rounded-xl bg-wright-accent px-4 py-3 text-sm font-medium text-wright-black transition-opacity hover:opacity-90 disabled:opacity-30"
          >Send</button>
        </div>
      </div>
    </div>
  )
}

