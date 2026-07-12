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
import { dispatch, focusOnWaypoint, type DispatchResult } from '../scene/mutators'
import { useUndoStack } from '../scene/undo-stack'
import { useStyleProfile } from '../studio/style-profile'
import { uploadRefImage } from '../refs/client'
import { useDecisions } from '../refs/decisions'
import QuestionCard, { type QuestionData, type QuestionOption, type Answer } from './QuestionCard'
import { DEV } from '../dev'

/** An image attached to the next directive (W2.3). `url` is the hosted URL the resolver
 *  receives; `preview` is the local object URL the chip shows while/after upload. */
interface Attachment { id: string; url: string; preview: string }

type Block =
  | { kind: 'thought'; id: string; text: string }   // legacy canned chips (old persisted msgs only)
  | { kind: 'text'; id: string; text: string }       // the agent's own streamed narration
  | { kind: 'step'; id: string; data: ChatStepData }
  | { kind: 'render'; id: string; url: string }
  | { kind: 'note'; id: string; text: string }   // read-only output surfaced as a visible card (describe_scene)
  | { kind: 'question'; id: string; data: QuestionData }  // ask_user (W3) — answered by a card click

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

// Example directives for the empty state — click to run. Doubles as a guide to what Wright does.
const SUGGESTIONS = [
  'Make the back wall warm terracotta plaster',
  'Add a low leather sofa facing the window',
  'Warm up the lighting to golden hour',
  'Lay an oak floor in the living room',
]

const HISTORY_KEY = 'wright.chat.v1'

// Agentic loop limits. The model gets to see its tool results and self-correct on error,
// capped so a stubborn miss can't spin. The scene snapshot carries state, so we only resend a
// short window of prior turns (older intent is already baked into the scene).
// A normal turn now uses 2 rounds (act, then a text-only confirmation round); leave headroom
// for one error-driven self-correction round on top of that, plus a question round (W3).
const MAX_ITERS = 5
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
    } else if (b.kind === 'question') {
      parts.push(`[asked: "${b.data.question}" → ${b.data.answer ?? 'unanswered'}]`)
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
  const [attached, setAttached] = useState<Attachment[]>([])
  /** True while an ask_user card waits for a click — the composer stays enabled so typing
   *  can bypass the question (W3). */
  const [awaitingAnswer, setAwaitingAnswer] = useState(false)
  const turnIdRef = useRef<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  /** Upload an image and chip it onto the next directive. */
  const attachBlob = useCallback(async (blob: Blob) => {
    const id = crypto.randomUUID()
    const preview = URL.createObjectURL(blob)
    const url = await uploadRefImage(blob)
    if (!url) { URL.revokeObjectURL(preview); return }
    setAttached((prev) => [...prev, { id, url, preview }].slice(0, 3)) // 3 refs is plenty per turn
  }, [])

  const onComposerPaste = useCallback((e: React.ClipboardEvent) => {
    const images = Array.from(e.clipboardData?.items ?? []).filter((it) => it.type.startsWith('image/'))
    if (images.length === 0) return
    e.preventDefault()
    images.forEach((it) => { const b = it.getAsFile(); if (b) void attachBlob(b) })
  }, [attachBlob])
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

  /** The one in-flight ask_user question (W3). The agentic loop awaits its promise; a card
   *  click resolves it. Never left dangling: a new user message or unmount resolves it
   *  `cancelled` so the old loop exits cleanly. */
  const pendingAnswerRef = useRef<{ blockId: string; assistantId: string; data: QuestionData; resolve: (a: Answer) => void } | null>(null)
  useEffect(() => () => {
    pendingAnswerRef.current?.resolve({ label: '', cancelled: true })
    pendingAnswerRef.current = null
  }, [])

  /** Derive the decisions-log key for an answered question (W2.5 write-back). */
  const decisionKeyFor = (data: QuestionData, opt?: QuestionOption): string | null => {
    if (opt?.kind === 'asset' && opt.asset_key) return opt.asset_key.split('.')[0]
    if (data.target?.startsWith('wall:')) return 'wall_material'
    if (data.target?.startsWith('region:')) return 'floor_material'
    return null
  }

  /** Card click (or "You pick" / chat-bypass). Patches the block inert, logs the decision,
   *  and resumes the awaiting loop. */
  const answerQuestion = useCallback((assistantId: string, blockId: string, data: QuestionData, a: Answer) => {
    const shown = a.cancelled ? '(answered in chat)' : a.label
    updateAssistant(assistantId, (m) => ({
      ...m,
      blocks: m.blocks.map((b) =>
        b.kind === 'question' && b.id === blockId ? { ...b, data: { ...b.data, answer: shown } } : b,
      ),
    }))
    if (!a.cancelled && !a.label.startsWith("designer's choice")) {
      const opt = data.options.find((o) => o.label === a.label)
      const key = decisionKeyFor(data, opt)
      if (key) useDecisions.getState().record(key, a.label, a.refId)
    }
    if (pendingAnswerRef.current?.blockId === blockId) {
      const { resolve } = pendingAnswerRef.current
      pendingAnswerRef.current = null
      resolve(a)
    }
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

  const handleSubmit = useCallback(async (override?: string) => {
    const text = (override ?? input).trim()
    if (!text) return
    // Busy is only interruptible while a question is open: typing then counts as the
    // answer "(user replied in chat instead)" — the old loop exits, this message flows
    // as a normal new turn (never a dangling await).
    if (loading && !pendingAnswerRef.current) return
    if (pendingAnswerRef.current) {
      const p = pendingAnswerRef.current
      answerQuestion(p.assistantId, p.blockId, p.data, { label: '', cancelled: true })
    }

    const refUrls = attached.map((a) => a.url)
    const userMsg: ChatMsg = { id: crypto.randomUUID(), role: 'user', content: text, blocks: [] }
    const replyId = crypto.randomUUID()
    // Turn token: if a question-bypass starts a new turn while the old loop is winding
    // down, the old loop's cleanup must not clobber this turn's loading state.
    turnIdRef.current = replyId
    setMessages((prev) => [...prev, userMsg, { id: replyId, role: 'assistant', content: null, blocks: [], loading: true }])
    setInput('')
    setAttached([])
    attached.forEach((a) => URL.revokeObjectURL(a.preview))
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
        const roundResults: (DispatchResult | null)[] = []
        // The round's ask_user, if any — its "result" is the user's click, awaited after
        // the stream ends (W3.2). null slot in roundResults until then.
        let ask: { blockId: string; data: QuestionData; index: number } | null = null
        let roundMessage = ''
        let streamError: string | null = null

        await sendChatStream(convo, activeProfileId, provider, {
          onToolCall: (call) => {
            updateAssistant(replyId, (m) => (m.loading ? { ...m, loading: false } : m))
            if (call.name === 'ask_user') {
              const a = call.arguments ?? {}
              const blockId = crypto.randomUUID()
              const data: QuestionData = {
                id: blockId,
                question: String(a.question ?? 'Which would you like?'),
                target: a.target ? String(a.target) : undefined,
                options: Array.isArray(a.options) ? (a.options as QuestionOption[]) : [],
              }
              appendBlock(replyId, { kind: 'question', id: blockId, data })
              if (data.target) focusOnWaypoint(data.target)
              ask = { blockId, data, index: roundCalls.length }
              roundCalls.push({ id: `call_${iter}_${roundCalls.length}`, name: call.name, arguments: call.arguments ?? {} })
              roundResults.push(null)
              return
            }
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
        }, model, refUrls)

        const err: string | null = streamError
        if (err) { updateAssistant(replyId, (m) => ({ ...m, loading: false, error: err })); break }
        if (roundCalls.length === 0) break  // model just talked → turn complete

        // A question round pauses here until the card is clicked (or bypassed by typing).
        let bypassed = false
        if (ask) {
          const pending = ask as { blockId: string; data: QuestionData; index: number }
          setAwaitingAnswer(true)
          const answer = await new Promise<Answer>((resolve) => {
            pendingAnswerRef.current = { blockId: pending.blockId, assistantId: replyId, data: pending.data, resolve }
          })
          setAwaitingAnswer(false)
          bypassed = answer.cancelled === true
          roundResults[pending.index] = {
            tool: 'ask_user',
            ok: true,
            detail: bypassed
              ? 'chosen: (user replied in chat instead — stop; their new message is the directive)'
              : `chosen: ${answer.label}${answer.refId ? ` (ref ${answer.refId})` : ''}`,
          }
        }

        // Record this round so a retry iteration can see what was tried and how it landed.
        convo.push({
          role: 'assistant',
          content: roundMessage || null,
          tool_calls: roundCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.arguments) } })),
        })
        roundCalls.forEach((c, i) => {
          const r = roundResults[i]
          convo.push({ role: 'tool', tool_call_id: c.id, content: !r ? 'ok' : r.ok ? `ok: ${r.detail ?? 'done'}` : `error: ${r.error ?? 'failed'}` })
        })
        if (bypassed) break  // the user's new message owns the session now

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
      // A bypassed question hands the session to the newer turn — only the owner of the
      // current turn token may reset shared state.
      if (turnIdRef.current === replyId) {
        setLoading(false)
        inputRef.current?.focus()
      }
    }
  }, [input, loading, attached, messages, activeProfileId, provider, model, updateAssistant, runToolCall, answerQuestion, appendBlock])

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSubmit() }
  }

  return (
    <div className="flex h-full flex-col font-ui">
      <header className="flex items-center justify-between border-b border-wright-border/70 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-wright-surface ring-1 ring-wright-border"><HammerMark /></span>
          <div className="flex flex-col leading-none">
            <span className="font-display text-[15px] tracking-wide text-wright-white">Wright</span>
            <span className="mt-1 text-[8.5px] uppercase tracking-[0.32em] text-wright-mute">Direct</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {messages.length > 0 && (
            <button
              onClick={clearSession}
              className="rounded-full px-2.5 py-1 text-[10px] uppercase tracking-[0.15em] text-wright-mute outline-none transition-colors hover:text-wright-white"
              title="Start a new session"
            >New</button>
          )}
          {DEV && provider === 'openrouter' && (
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              title="Model (OpenRouter) — A/B latency & tool-use reliability"
              className="rounded-full border border-wright-border bg-wright-surface/60 px-2.5 py-1 text-[11px] text-wright-mute outline-none transition-colors hover:border-wright-accent/50 hover:text-wright-white"
            >
              {MODELS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          )}
          {DEV && (
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as Provider)}
              className="rounded-full border border-wright-border bg-wright-surface/60 px-2.5 py-1 text-[11px] text-wright-mute outline-none transition-colors hover:border-wright-accent/50 hover:text-wright-white"
            >
              {PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          )}
        </div>
      </header>

      <div className="wright-chat-atmos flex-1 space-y-5 overflow-y-auto px-5 py-6">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-7 px-8">
            <div className="wright-step-in flex flex-col items-center gap-5">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-wright-surface ring-1 ring-wright-border">
                <span className="scale-150"><HammerMark /></span>
              </span>
              <div className="max-w-[320px] text-center">
                <h2 className="font-display text-[26px] leading-tight text-wright-white">What are we making?</h2>
                <p className="mx-auto mt-2.5 max-w-[260px] text-[13px] leading-relaxed text-wright-mute">
                  Describe a change and Wright builds it into your space — materials, furniture, light.
                </p>
              </div>
            </div>
            <div className="flex w-full max-w-[330px] flex-col gap-2">
              {SUGGESTIONS.map((s, i) => (
                <button
                  key={s}
                  onClick={() => handleSubmit(s)}
                  className="wright-step-in group flex items-center gap-2.5 rounded-xl border border-wright-border bg-wright-surface/40 px-3.5 py-2.5 text-left text-[13px] text-wright-white/70 transition-all hover:border-wright-accent/50 hover:bg-wright-surface hover:text-wright-white"
                  style={{ animationDelay: `${120 + i * 70}ms` }}
                >
                  <span className="text-wright-accent/50 transition-colors group-hover:text-wright-accent">↗</span>
                  <span className="flex-1">{s}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => {
          if (msg.role === 'user') {
            // A calm, right-aligned directive bubble — clean and quiet (Claude-style).
            return (
              <div key={msg.id} className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl rounded-tr-md bg-wright-surface px-4 py-2.5 text-[14px] leading-relaxed text-wright-white/90">{msg.content}</p>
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
                      <div key={b.id} className="wright-text-in max-w-[94%] text-[14.5px] leading-7 text-wright-white/85">
                        {live
                          ? <span className="whitespace-pre-wrap">{b.text}<span className="wright-caret" /></span>
                          : <Markdown text={b.text} />}
                      </div>
                    )
                  }
                  if (b.kind === 'step') {
                    return <ChatStep key={b.id} step={b.data} />
                  }
                  if (b.kind === 'question') {
                    return (
                      <QuestionCard
                        key={b.id}
                        data={b.data}
                        onAnswer={(a) => answerQuestion(msg.id, b.id, b.data, a)}
                      />
                    )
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
                  <div className="max-w-[94%] text-[14.5px] leading-7 text-wright-white/85"><Markdown text={msg.content} /></div>
                )}

                {showLoader && <HammerLoader />}
              </div>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-wright-border/70 px-4 pb-4 pt-3">
        {/* Attached references for the next directive (W2.3) */}
        {attached.length > 0 && (
          <div className="mb-2 flex gap-2 px-1">
            {attached.map((a) => (
              <div key={a.id} className="group/chip relative h-12 w-12 overflow-hidden rounded-lg ring-1 ring-wright-border">
                <img src={a.preview} alt="attached reference" className="h-full w-full object-cover" />
                <button
                  onClick={() => setAttached((prev) => prev.filter((x) => x.id !== a.id))}
                  aria-label="Remove attachment"
                  className="absolute inset-0 grid place-items-center bg-wright-black/60 text-xs text-wright-white opacity-0 transition-opacity group-hover/chip:opacity-100"
                >✕</button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2 rounded-2xl border border-wright-border bg-wright-surface/70 px-3 py-2 transition-colors focus-within:border-wright-accent/60">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              Array.from(e.target.files ?? []).forEach((f) => { void attachBlob(f) })
              e.target.value = ''
            }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            aria-label="Attach a reference image"
            title="Attach a reference image (or paste one)"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-wright-mute transition-colors hover:text-wright-white disabled:opacity-40"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" /></svg>
          </button>
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onComposerPaste}
            placeholder={awaitingAnswer ? 'Pick an option above, or just reply…' : 'Describe a change…'}
            disabled={loading && !awaitingAnswer}
            rows={1}
            className="flex-1 resize-none bg-transparent px-1 py-1.5 text-[14px] leading-relaxed text-wright-white placeholder-wright-mute outline-none disabled:opacity-50"
            style={{ maxHeight: '140px' }}
            onInput={(e) => { const t = e.currentTarget; t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 140)}px` }}
          />
          <button
            onClick={() => handleSubmit()}
            disabled={(loading && !awaitingAnswer) || !input.trim()}
            aria-label="Send"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-wright-accent text-wright-black transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:bg-wright-border disabled:text-wright-mute"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
          </button>
        </div>
        <p className="mt-1.5 px-1.5 text-[10px] text-wright-mute/60"><span className="font-mono">⏎</span> to send · <span className="font-mono">⇧⏎</span> for a new line</p>
      </div>
    </div>
  )
}

