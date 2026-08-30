/**
 * ChatPanel — the directive rail. The designer describes a change; the Resolver returns
 * typed tool calls; the Mutator applies them to the scene. The transcript reads like an
 * agent working: streamed prose, quiet grouped tool activity, and a checkpoint card per
 * mutating turn (what changed · bill delta · undo).
 */
import { useState, useRef, useEffect, useCallback } from 'react'
import ChatStep, { type ChatStepData, type StepStatus } from './ChatStep'
import Markdown from './Markdown'
import WorkingIndicator, { ThinkingLine } from './WorkingIndicator'
import { sendChatStream, renderScene, type Provider, type ToolCall, type ResolverMessage } from '../resolver/client'
import { dispatch, focusOnWaypoint, type DispatchResult } from '../scene/mutators'
import { useScene } from '../scene/store'
import { useUndoStack } from '../scene/undo-stack'
import { useStyleProfile } from '../refs/profile-bridge'
import { uploadRefImage } from '../refs/client'
import { useDecisions } from '../refs/decisions'
import { billTotalSnapshot } from '../sourcing/bill'
import { fmtCompact } from '../sourcing/finishes'
import { useStage } from './stage'
import { useRenders } from './renders'
import { useRenderProgress } from './render-progress'
import QuestionCard, { type QuestionData, type QuestionOption, type Answer } from './QuestionCard'
import { DEV } from '../dev'
import Img from '../ui/Img'
import { track } from '../analytics/track'
import { prewarmForBrief } from '../scene/asset-prewarm'
import { useProjects } from '../projects/store'
import { reviewPrompt } from './review'
import { compositionReport } from '../scene/composition'
import { lookAtRoom } from './look'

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
  | { kind: 'checkpoint'; id: string; data: CheckpointData } // end of a mutating turn

interface CheckpointData {
  edits: number
  /** Bill delta across the turn, EGP. 0 = unknown/unchanged (async prices may lag). */
  delta: number
  undone?: boolean
}

interface ChatMsg {
  id: string
  role: 'user' | 'assistant'
  content: string | null
  blocks: Block[]
  loading?: boolean
  /** The model's thinking as it streams. Shown only while the message is still working, and
   *  never persisted as content — it is a progress tell, not part of the transcript. */
  thinking?: string
  error?: string
  /** Hosted reference-image URLs this user turn carried. Kept so the images stay in the
   *  conversation instead of informing one turn and vanishing -- see buildBaseHistory. */
  refUrls?: string[]
}

const PROVIDERS: { value: Provider; label: string }[] = [
  { value: 'openrouter', label: 'OpenRouter' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'gemini', label: 'Gemini' },
]

// OpenRouter model options — two tiers. FAST is the daily-driver edit loop (latency is the
// product feel); SOTA is for demo runs and eval.
//
// EVERY ENTRY MUST SUPPORT TOOL CALLING **AND** IMAGE INPUT. The loop is tool-driven and a
// reference is a photograph, so a text-only model cannot do the job — and it fails silently,
// looking exactly like a model that will not follow a reference. The previous default,
// deepseek-v4-flash, is text-only: every reference pinned while it was selected was ignored.
//
// Labels carry the measured cost of a ten-turn session (~15 calls against a 14.7k-token
// input floor), because the difference between the cheapest and dearest here is 50x.
// Ids and modalities verified against the live OpenRouter /models endpoint (2026-08-30).
const DEFAULT_MODEL = 'openai/gpt-5.6-luna'
const MODEL_GROUPS: { group: string; models: { value: string; label: string }[] }[] = [
  // TRIMMED TO THREE, DELIBERATELY. The picker had ten entries, which is a testing rig, not a
  // product surface: every extra model is another combination whose behaviour nobody checks,
  // and a user picking one at random gets whatever that model happens to do with the tool
  // surface. These three cover the range that matters — cheap/fast, cheapest-with-vision, and
  // a SOTA reference to measure the other two against.
  //
  // Every one of them must be VISION-CAPABLE: references are photographs and peek_room hands
  // back an image, so a text-only model fails silently, looking exactly like a model that
  // ignores references. That is what the previous default did.
  {
    group: 'Fast',
    models: [
      { value: 'openai/gpt-5.6-luna', label: 'GPT-5.6 Luna — $0.04' },        // default
      { value: 'qwen/qwen3.8-flash', label: 'Qwen 3.8 Flash — $0.03' },       // fastest
    ],
  },
  {
    group: 'SOTA',
    models: [
      { value: 'anthropic/claude-sonnet-5', label: 'Claude Sonnet 5 — $0.41' },
    ],
  },
]
const MODELS: { value: string; label: string }[] = MODEL_GROUPS.flatMap((g) => g.models)
const MODEL_KEY = 'wright.model'

// Example directives for the empty state — click to run. Doubles as a guide to what Wright does.
const SUGGESTIONS = [
  'Make the back wall warm terracotta plaster',
  'Add a low leather sofa facing the window',
  'Warm up the lighting to golden hour',
  'Lay an oak floor in the living room',
]

/**
 * Chat history is stored PER PROJECT. It used to live under one global key, so opening a new
 * project inherited the previous one's transcript — the model then resolved "the sofa" and
 * "undo that" against a room that no longer existed.
 */
const HISTORY_KEY = 'wright.chat.v1'
const historyKey = (projectId: string | null) => (projectId ? `${HISTORY_KEY}:${projectId}` : HISTORY_KEY)

// Agentic loop limits. The model gets to see its tool results and self-correct on error,
// capped so a stubborn miss can't spin. The scene snapshot carries state, so we only resend a
// short window of prior turns (older intent is already baked into the scene).
// A turn now ends when a round changes nothing (see REVIEW_ENABLED), so this is no longer the
// normal stopping mechanism — it is the runaway guard for a model that keeps editing without
// ever settling. Raised from 9 because review passes are unbounded and a whole-apartment
// directive legitimately works room-by-room, fixing as it goes.
const MAX_ITERS = 24

/**
 * Whether a turn shows the model the room it just built and lets it revise.
 *
 * There is deliberately NO pass limit. While a round is still changing the room the model
 * gets another look; the moment a round changes nothing, the turn ends. A directive that was
 * right first time costs one confirming round; one that needs six fixes gets six. A fixed cap
 * would stop a design mid-fix, which is the failure this exists to remove. MAX_ITERS remains
 * as the runaway guard, nothing more.
 *
 * Set to false to restore the old behaviour, where a turn ended the moment one round
 * succeeded and the model never saw its own output.
 */
const REVIEW_ENABLED = true

/**
 * How many times the model may peek in one turn.
 *
 * Looking is cheap but not free — each peek is a round-trip and an image in the context — and
 * an unbounded looker can trade every round for another look and never finish. This is a
 * budget it is told about, not a silent cut-off.
 */
const MAX_PEEKS = 8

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
    .map((m): ResolverMessage => {
      if (m.role !== 'user') return { role: 'assistant', content: assistantSummary(m) }
      // A reference the user pinned is not a one-turn instruction -- it anchors the rest of
      // the session ("match the second pin", "warmer than that one"). Flattening history to
      // plain strings dropped every image after the turn it arrived on, leaving the model to
      // work from text index lines alone. Rebuild those turns as multimodal content parts.
      if (!m.refUrls?.length) return { role: 'user', content: m.content ?? '' }
      return {
        role: 'user',
        content: [
          { type: 'text', text: m.content ?? '' },
          ...m.refUrls.map((url) => ({ type: 'image_url' as const, image_url: { url } })),
        ],
      }
    })
}

/** Strip volatile fields so a reload never resurrects a stuck "loading" turn. */
function persistableMessages(msgs: ChatMsg[]): ChatMsg[] {
  return msgs
    .filter((m) => !m.loading)
    .map((m) => ({ ...m, loading: false }))
}

function loadHistory(projectId: string | null): ChatMsg[] {
  try {
    const raw = localStorage.getItem(historyKey(projectId))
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

/** Chunk an assistant turn's blocks so runs of consecutive steps render as one
 *  collapsible activity group (the Cursor "N actions" pattern). */
type Chunk = { kind: 'blocks'; items: Block[] } | { kind: 'steps'; items: Extract<Block, { kind: 'step' }>[] }
function chunkBlocks(blocks: Block[]): Chunk[] {
  const out: Chunk[] = []
  for (const b of blocks) {
    const last = out[out.length - 1]
    if (b.kind === 'step') {
      if (last?.kind === 'steps') last.items.push(b)
      else out.push({ kind: 'steps', items: [b] })
    } else {
      if (last?.kind === 'blocks') last.items.push(b)
      else out.push({ kind: 'blocks', items: [b] })
    }
  }
  return out
}

/** A run of tool calls, collapsible. Open while the turn is live; history mounts closed. */
function ActivityGroup({ steps, live }: { steps: Extract<Block, { kind: 'step' }>[]; live: boolean }) {
  const [open, setOpen] = useState(live)
  // Outcome-first framing: the header counts what LANDED. Failed intermediate attempts are
  // normal agent-loop feedback — visible inside the expansion, never the headline.
  const done = steps.filter((s) => s.data.status === 'done').length
  const scheme = steps.find((s) => (s.data.toolName === 'design_apartment' || s.data.toolName === 'furnish_room') && s.data.status === 'done')
  const schemeRooms = scheme?.data.detail?.split('\n').filter(Boolean).length ?? 0
  const label = scheme
    ? `${scheme.data.toolName === 'design_apartment' ? 'Apartment scheme' : 'Room scheme'} — ${schemeRooms} ${schemeRooms === 1 ? 'line' : 'lines'}`
    : steps.length === 1
      ? steps[0].data.toolName.replace(/_/g, ' ')
      : `${done || steps.length} change${(done || steps.length) === 1 ? '' : 's'}`

  if (steps.length === 1 && live) return <ChatStep step={steps[0].data} />

  return (
    <div className="step-in overflow-hidden rounded-lg border border-hairline bg-panel">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition-colors hover:bg-inset"
      >
        <span className={`text-[10px] text-mute transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
        <span className="flex-1 text-[12px] text-ink-soft">{label}</span>
        <span className={`h-1.5 w-1.5 rounded-full ${done ? 'bg-emerald-500/70' : 'bg-mute/50'}`} />
      </button>
      {open && (
        <div className="border-t border-hairline px-1 py-1">
          {steps.map((s) => <ChatStep key={s.id} step={s.data} />)}
        </div>
      )}
    </div>
  )
}

export default function ChatPanel() {
  const projectId = useProjects((s) => s.currentId)
  const [messages, setMessages] = useState<ChatMsg[]>(() => loadHistory(useProjects.getState().currentId))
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
  const scrollerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const activeProfileId = useStyleProfile((s) => s.activeId)

  // Follow the newest content, but only when the user is already near the bottom — never yank
  // them down while they've scrolled up to read. Instant (not smooth) so a stream of tokens
  // doesn't restart a scroll animation on every delta (the old 'smooth' made streaming judder).
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 140) {
      bottomRef.current?.scrollIntoView({ block: 'end' })
    }
  }, [messages])

  useEffect(() => {
    try { localStorage.setItem(historyKey(projectId), JSON.stringify(persistableMessages(messages))) } catch { /* quota — ignore */ }
  }, [messages, projectId])

  // Switching project swaps the transcript with it. Without this the previous project's chat
  // stayed on screen and went on being sent to the model as history for the new room.
  const loadedFor = useRef(projectId)
  useEffect(() => {
    if (loadedFor.current === projectId) return
    loadedFor.current = projectId
    setMessages(loadHistory(projectId))
  }, [projectId])

  useEffect(() => { try { localStorage.setItem(MODEL_KEY, model) } catch { /* ignore */ } }, [model])

  const clearSession = useCallback(() => {
    setMessages([])
    try { localStorage.removeItem(historyKey(projectId)) } catch { /* ignore */ }
  }, [projectId])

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
  // Buffer for streamed reasoning: accumulated per turn, flushed to state on a timer.
  const thinkBuf = useRef('')
  const thinkTimer = useRef<number | null>(null)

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

  /** Render request inline — shows in the chat AND lands in the Renders tab. */
  const handleRender = useCallback(async (assistantId: string, viewWaypoint?: string | null): Promise<string | null> => {
    useRenderProgress.getState().begin()
    try {
      const url = await renderScene(useStyleProfile.getState().activeId, viewWaypoint)
      useRenders.getState().add(url)
      appendBlock(assistantId, { kind: 'render', id: crypto.randomUUID(), url })
      return url
    } catch (e) {
      // Don't swallow it — surface why (e.g. "walk into a room first") as a visible note.
      const text = e instanceof Error ? e.message : 'Render failed — try again.'
      appendBlock(assistantId, { kind: 'note', id: crypto.randomUUID(), text })
      return null
    } finally {
      useRenderProgress.getState().end()
    }
  }, [appendBlock])

  /** Apply one tool call as it streams in: running step → dispatch → outcome. The agent's own
   *  streamed narration (not a canned chip) is what precedes the step now.
   *  Returns the dispatch result so the agentic loop can feed it back to the model. */
  const pendingLooks = useRef<{ zoneId: string; zoneName: string }[]>([])

  const runToolCall = useCallback((assistantId: string, call: ToolCall): DispatchResult => {
    const stepId = crypto.randomUUID()
    appendBlock(assistantId, {
      kind: 'step',
      id: stepId,
      data: { id: stepId, toolName: call.name, args: call.arguments ?? {}, status: 'running', startedAt: Date.now() },
    })

    const [result] = dispatch(
      [call],
      (vw) => { void handleRender(assistantId, vw) },
      'agent',
      (zoneId, zoneName) => { pendingLooks.current.push({ zoneId, zoneName }) },
    )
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

    track('chat_sent', { chars: text.length, refs: attached.length })
    const refUrls = attached.map((a) => a.url)
    const userMsg: ChatMsg = {
      id: crypto.randomUUID(), role: 'user', content: text, blocks: [],
      // Recorded so the reference stays in the conversation on later turns, not just this one.
      ...(refUrls.length ? { refUrls } : {}),
    }
    const replyId = crypto.randomUUID()
    thinkBuf.current = ''
    // Turn token: if a question-bypass starts a new turn while the old loop is winding
    // down, the old loop's cleanup must not clobber this turn's loading state.
    turnIdRef.current = replyId
    setMessages((prev) => [...prev, userMsg, { id: replyId, role: 'assistant', content: null, blocks: [], loading: true }])

    // Warm the GLBs this brief is likely to need while the model thinks. A turn spends ~2.7s
    // waiting on the resolver with the network idle, and a sofa is ~1.5s of download AFTER
    // the tool call lands -- so overlapping the two is worth more than any further prompt
    // tuning. Fire-and-forget; a wrong guess costs only bandwidth.
    prewarmForBrief(text)
    setInput('')
    setAttached([])
    attached.forEach((a) => URL.revokeObjectURL(a.preview))
    setLoading(true)

    // Checkpoint baseline: scene + bill before any of this turn's mutations land.
    const sceneBefore = JSON.stringify(useScene.getState().scene)
    const billBefore = billTotalSnapshot()

    // Working conversation for THIS turn. Starts from the bounded cross-turn history + the new
    // user message; the loop appends the model's tool calls + their results so it can self-
    // correct (sendChatStream also ships the fresh scene snapshot each round).
    const convo: ResolverMessage[] = [...buildBaseHistory(messages), { role: 'user', content: text }]

    // One undo checkpoint per turn (across all loop iterations), opened lazily on the first
    // mutating call. Skipped for undo/redo turns so they operate on the existing stack.
    let began = false
    let isUndoTurn = false
    let okEdits = 0
    let reviews = 0
    let peeks = 0
    const peekedRooms: string[] = []

    try {
      for (let iter = 0; iter < MAX_ITERS; iter++) {
        const roundCalls: { id: string; name: string; arguments: Record<string, unknown> }[] = []
        const roundResults: (DispatchResult | null)[] = []
        // The round's ask_user, if any — its "result" is the user's click, awaited after
        // the stream ends (W3.2). null slot in roundResults until then.
        let ask: { blockId: string; data: QuestionData; index: number } | null = null
        let roundMessage = ''
        let streamError: string | null = null
        /** okEdits is cumulative across the turn; the loop needs THIS round's count. */
        const editsAtRoundStart = okEdits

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
              // Point the camera at what it's asking about.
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
            if (result.ok && !['describe_scene', 'render_view', 'peek_room', 'undo', 'redo'].includes(call.name)) okEdits++
            roundCalls.push({ id, name: call.name, arguments: call.arguments ?? {} })
            roundResults.push(result)
          },
          // Stream the agent's narration into the transcript, interleaved with tool steps.
          onMessageDelta: (chunk) => {
            roundMessage += chunk
            appendTextDelta(replyId, chunk)
          },
          // THINKING, LIVE. At effort=high the model can reason for many seconds before the
          // first tool call, and the UI had nothing to show for it — the turn looked hung
          // rather than busy. Buffered through a ref and flushed on a timer: a token-rate
          // setState here would re-render the whole transcript hundreds of times a turn.
          onReasoningDelta: (chunk) => {
            thinkBuf.current += chunk
            if (thinkTimer.current == null) {
              thinkTimer.current = window.setTimeout(() => {
                thinkTimer.current = null
                const text = thinkBuf.current
                updateAssistant(replyId, (m) => ({ ...m, thinking: text }))
              }, 140)
            }
          },
          onMessage: (msg) => {
            roundMessage = msg
            appendBlock(replyId, { kind: 'text', id: crypto.randomUUID(), text: msg })
          },
          onError: (detail) => { streamError = detail },
        }, model, refUrls)

        const err: string | null = streamError
        if (err) { updateAssistant(replyId, (m) => ({ ...m, loading: false, thinking: undefined, error: err })); break }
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

        // ANSWER ANY peek_room WITH THE ACTUAL PICTURE. A tool result is a string, so the
        // image arrives as a follow-up image message — the same shape a pinned reference takes,
        // which every model in the picker already reads. Rendered off-screen from that room's
        // fixed dollhouse camera, so the user's own view never moves while the model looks.
        if (pendingLooks.current.length) {
          const looks = pendingLooks.current.splice(0)
          for (const l of looks) {
            if (peeks >= MAX_PEEKS) {
              convo.push({ role: 'user', content: `You have looked ${peeks} times this turn, which is the limit. Decide from what you have already seen and finish the room.` })
              break
            }
            peeks++
            if (!peekedRooms.includes(l.zoneName)) peekedRooms.push(l.zoneName)
            const shot = await lookAtRoom(l.zoneId, l.zoneName)
            convo.push(shot
              ? {
                  role: 'user',
                  content: [
                    { type: 'text', text: `${l.zoneName}, as it stands right now:` },
                    { type: 'image_url', image_url: { url: shot.url } },
                  ],
                }
              // Say so plainly rather than staying silent: a model that asked to look and got
              // nothing back will otherwise assume it saw an empty room.
              : { role: 'user', content: `Could not render ${l.zoneName} just now — judge it from the PLAN and the scene instead.` })
          }
          continue   // let it look before it decides anything else
        }
        if (bypassed) break  // the user's new message owns the session now

        // STOP HERE when the round fully succeeded and the model already spoke. Looping
        // again for a closing confirmation costs a whole extra round-trip -- measured at
        // ~2.6s and a full ~12k-token prompt -- during which `loading` keeps the composer
        // disabled. The user is then staring at a finished change they cannot act on, which
        // is precisely the sluggishness a co-editing loop must not have. They have already
        // seen the lead-in line, the change itself in the viewport, and the checkpoint card.
        //
        // We DO loop when it matters: a failed call (so the model can self-correct against
        // the error), or a round that acted without saying anything.
        const allOk = roundResults.every((r) => r == null || r.ok)
        if (allOk && roundMessage.trim().length > 0 && !ask) {
          // ...unless the round CHANGED THE ROOM. Then give the model one look at what it
          // actually produced before letting the turn end.
          //
          // Until now a turn was one shot: the model emitted its calls, narrated, and the
          // loop stopped — so it never saw the arrangement it had just made, and could not
          // tell that a sofa had ended up facing a doorway or a rug had landed beside the
          // seating instead of under it. Every call already ships a fresh scene snapshot, so
          // the next round shows it the real result, with every piece's true position and
          // size; the only thing missing was a reason to take that round.
          //
          // THE MODEL DECIDES WHEN IT IS DONE, not a counter. While a round is still changing
          // the room, it gets another look; the moment a round changes nothing — it answers
          // the review with a sentence and no tool calls — the turn ends. So a directive that
          // was right first time costs exactly one extra round to confirm, and one that needs
          // six passes gets six. A fixed cap would stop a design mid-fix, which is the whole
          // failure being fixed here.
          //
          // Gated on THIS round's edits, not the turn's total: okEdits is cumulative, so
          // testing it would keep requesting reviews after the model had already gone quiet
          // and spin until MAX_ITERS.
          const roundEdits = okEdits - editsAtRoundStart
          if (REVIEW_ENABLED && roundEdits > 0) {
            reviews++
            convo.push({ role: 'user', content: reviewPrompt(useScene.getState().scene, peekedRooms, compositionReport(useScene.getState().scene)) })
            continue
          }
          break
        }
      }
      // commit() keeps the step only if the scene actually changed (drops render-only turns).
      if (began) useUndoStack.getState().commit()

      // Checkpoint card: only for turns that actually changed the scene (not undo/redo).
      const sceneChanged = JSON.stringify(useScene.getState().scene) !== sceneBefore
      if (began && sceneChanged && okEdits > 0) {
        appendBlock(replyId, {
          kind: 'checkpoint',
          id: crypto.randomUUID(),
          data: { edits: okEdits, delta: billTotalSnapshot() - billBefore },
        })
      }
      if (thinkTimer.current != null) { clearTimeout(thinkTimer.current); thinkTimer.current = null }
      updateAssistant(replyId, (m) => ({ ...m, loading: false, thinking: undefined }))
    } catch (e) {
      const error = e instanceof Error ? e.message : 'Request failed'
      updateAssistant(replyId, (m) => ({ ...m, loading: false, thinking: undefined, error }))
    } finally {
      // A bypassed question hands the session to the newer turn — only the owner of the
      // current turn token may reset shared state.
      if (turnIdRef.current === replyId) {
        setLoading(false)
        inputRef.current?.focus()
      }
    }
  }, [input, loading, attached, messages, activeProfileId, provider, model, updateAssistant, runToolCall, answerQuestion, appendBlock, appendTextDelta])

  // Home → Workspace handoff: a directive typed on Home fires as the first message.
  useEffect(() => {
    const d = useStage.getState().takePendingDirective()
    if (d) void handleSubmit(d)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Undo from a checkpoint card — same stack as ⌘Z; marks the card so history is honest. */
  const undoCheckpoint = useCallback((assistantId: string, blockId: string) => {
    if (!useUndoStack.getState().undo()) return
    updateAssistant(assistantId, (m) => ({
      ...m,
      blocks: m.blocks.map((b) =>
        b.kind === 'checkpoint' && b.id === blockId ? { ...b, data: { ...b.data, undone: true } } : b,
      ),
    }))
  }, [updateAssistant])

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSubmit() }
  }

  // The latest checkpoint in the newest assistant message is the only one offering Undo —
  // older cards are history, not controls.
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant')
  const lastCheckpointId = lastAssistant
    ? [...lastAssistant.blocks].reverse().find((b) => b.kind === 'checkpoint')?.id
    : undefined

  return (
    <div className="flex h-full flex-col bg-panel">
      <header className="flex items-center justify-between border-b border-hairline px-4 py-2.5">
        <span className="text-[12px] font-medium text-ink-soft">Session</span>
        <div className="flex items-center gap-1.5">
          {messages.length > 0 && (
            <button
              onClick={clearSession}
              className="rounded-md px-2 py-1 text-[11.5px] text-mute outline-none transition-colors hover:bg-inset hover:text-ink"
              title="Start a new session"
            >New session</button>
          )}
          {provider === 'openrouter' && (
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              title="Resolver model (OpenRouter). Fast = daily edit loop; SOTA = demo runs."
              className="rounded-md border border-hairline bg-panel px-2 py-1 text-[11px] text-ink-soft outline-none transition-colors hover:border-line"
            >
              {MODEL_GROUPS.map((g) => (
                <optgroup key={g.group} label={g.group}>
                  {g.models.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </optgroup>
              ))}
            </select>
          )}
          {DEV && (
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as Provider)}
              className="rounded-md border border-hairline bg-panel px-2 py-1 text-[11px] text-ink-soft outline-none transition-colors hover:border-line"
            >
              {PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          )}
        </div>
      </header>

      <div ref={scrollerRef} className="flex-1 space-y-6 overflow-y-auto px-5 py-6">
        {messages.length === 0 && (
          <div className="flex h-full flex-col justify-end gap-6 pb-2">
            <div>
              <h2 className="text-[17px] font-medium text-ink">Direct the room.</h2>
              <p className="mt-1.5 max-w-[300px] text-[13px] leading-relaxed text-mute">
                Describe a change and Wright builds it into the space — materials, furniture, light. Every edit is exact.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              {SUGGESTIONS.map((s, i) => (
                <button
                  key={s}
                  onClick={() => handleSubmit(s)}
                  className="step-in rounded-xl border border-hairline bg-panel px-3.5 py-2.5 text-left text-[13px] text-ink-soft transition-colors hover:border-line hover:bg-inset hover:text-ink"
                  style={{ animationDelay: `${80 + i * 60}ms` }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => {
          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl rounded-br-md bg-inset px-4 py-2.5 text-[14px] leading-relaxed text-ink">{msg.content}</p>
              </div>
            )
          }

          // Assistant turn: interleaved narration / grouped activity / cards.
          const last = msg.blocks[msg.blocks.length - 1]
          const streamingText = !!msg.loading && last?.kind === 'text'
          const showLoader = !!msg.loading && !streamingText
          const chunks = chunkBlocks(msg.blocks)
          return (
            <div key={msg.id} className="flex w-full flex-col gap-2">
              {msg.error && <p className="text-[12px] text-red-600">{msg.error}</p>}

              {chunks.map((chunk, ci) => {
                if (chunk.kind === 'steps') {
                  return <ActivityGroup key={chunk.items[0].id} steps={chunk.items} live={!!msg.loading} />
                }
                return chunk.items.map((b) => {
                  if (b.kind === 'thought') {
                    return <p key={b.id} className="text-in text-[12px] italic text-mute">{b.text}</p>
                  }
                  if (b.kind === 'text') {
                    const live = ci === chunks.length - 1 && b === chunk.items[chunk.items.length - 1] && streamingText
                    return (
                      <div key={b.id} className="text-in text-[14px] leading-[1.7] text-ink">
                        {live
                          ? <span className="whitespace-pre-wrap">{b.text}<span className="stream-caret" /></span>
                          : <Markdown text={b.text} />}
                      </div>
                    )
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
                      <div key={b.id} className="step-in rounded-lg border border-hairline bg-panel px-3.5 py-2.5 text-[13px] text-ink">
                        <Markdown text={b.text} />
                      </div>
                    )
                  }
                  if (b.kind === 'checkpoint') {
                    const canUndo = b.id === lastCheckpointId && !b.data.undone
                    return (
                      <div key={b.id} className="step-in flex items-center justify-between gap-3 rounded-lg border border-hairline bg-inset px-3 py-2">
                        <span className="text-[12px] text-ink-soft">
                          {b.data.undone ? 'Undone — ' : ''}{b.data.edits} {b.data.edits === 1 ? 'change' : 'changes'} applied
                          {b.data.delta !== 0 && (
                            <span className="ml-2 font-data text-[11px] text-mute">
                              Bill {b.data.delta > 0 ? '+' : '−'}{fmtCompact(Math.abs(b.data.delta))}
                            </span>
                          )}
                        </span>
                        {canUndo && (
                          <button
                            onClick={() => undoCheckpoint(msg.id, b.id)}
                            className="shrink-0 rounded-md border border-hairline bg-panel px-2 py-0.5 text-[11.5px] text-ink-soft transition-colors hover:border-line hover:text-ink"
                          >
                            Undo
                          </button>
                        )}
                      </div>
                    )
                  }
                  if (b.kind === 'render') {
                    return (
                      <div key={b.id} className="step-in overflow-hidden rounded-xl border border-hairline">
                        <Img src={b.url} alt="Render" className="aspect-[4/3] w-full" />
                        <div className="bg-panel px-3 py-1.5">
                          <span className="text-[11px] text-mute">Render</span>
                        </div>
                      </div>
                    )
                  }
                  return null // 'step' never lands in a 'blocks' chunk
                })
              })}

              {/* Legacy fallback: messages persisted before narration became `text` blocks. */}
              {msg.content && !msg.blocks.some((b) => b.kind === 'text') && (
                <div className="text-[14px] leading-[1.7] text-ink"><Markdown text={msg.content} /></div>
              )}

              {showLoader && (
                msg.thinking
                  ? <ThinkingLine text={msg.thinking} />
                  : <WorkingIndicator />
              )}
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-hairline px-3 pb-3 pt-2.5">
        {/* Attached references for the next directive (W2.3) */}
        {attached.length > 0 && (
          <div className="mb-2 flex gap-2 px-1">
            {attached.map((a) => (
              <div key={a.id} className="group/chip relative h-12 w-12 overflow-hidden rounded-lg ring-1 ring-hairline">
                <img src={a.preview} alt="attached reference" className="h-full w-full object-cover" />
                <button
                  onClick={() => setAttached((prev) => prev.filter((x) => x.id !== a.id))}
                  aria-label="Remove attachment"
                  className="absolute inset-0 grid place-items-center bg-ink/60 text-xs text-white opacity-0 transition-opacity group-hover/chip:opacity-100"
                >✕</button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-end gap-1.5 rounded-2xl border border-hairline bg-panel px-2.5 py-2 shadow-sm transition-all focus-within:border-line focus-within:shadow-md">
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
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-mute transition-colors hover:bg-inset hover:text-ink disabled:opacity-40"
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
            // Never disabled. A turn takes ~3.4s and people iterate fast in this loop -- being
            // unable to even START composing the next instruction is felt as the app being
            // slow, when it is only busy. Submission is still gated below, so nothing is sent
            // mid-turn; the draft simply waits with them.
            disabled={false}
            rows={1}
            className="flex-1 resize-none bg-transparent px-1 py-1.5 text-[13.5px] leading-relaxed text-ink placeholder-mute outline-none disabled:opacity-50"
            style={{ maxHeight: '140px' }}
            onInput={(e) => { const t = e.currentTarget; t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 140)}px` }}
          />
          <button
            onClick={() => handleSubmit()}
            disabled={(loading && !awaitingAnswer) || !input.trim()}
            aria-label="Send"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brass text-white transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:bg-inset disabled:text-mute"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
          </button>
        </div>
        <p className="mt-1.5 px-1 text-[10.5px] text-mute"><span className="font-data">⏎</span> to send · <span className="font-data">⇧⏎</span> for a new line</p>
      </div>
    </div>
  )
}
