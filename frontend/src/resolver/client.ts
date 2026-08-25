/**
 * Resolver client — talks to the stateless backend.
 *
 * Every chat call ships a fresh scene snapshot + the derived waypoint registry, so the
 * Resolver always reasons over the live source of truth. Every render ships a faithful
 * description serialized from the current scene.
 */
import { useScene } from '../scene/store'
import { zoneNodeForPoint } from '../scene/collision'
import { sceneSummary, renderDescription } from '../scene/serialize'
import { buildWaypoints, resolveView } from '../scene/waypoints'
import { useEditMemory } from '../scene/edit-memory'
import { useSelection } from '../scene/selection'
import { useUndoStack } from '../scene/undo-stack'
import { useLibrary } from '../refs/library'
import { uploadRefImage } from '../refs/client'
import { captureViewport, cameraScenePos } from '../render3d/capture'
import { useCameraRig } from '../render3d/camera-rig'
import { useReplay, replayTurn, type ReplayEvent } from './replay'
import { useCannedRenders } from '../workspace/canned-renders'
import { runRenderJob } from '../jobs/client'
import { bearerHeader } from '../auth/store'
import { apiUrl } from '../api-base'
import { retrieve, promptLine } from '../refs/retrieve'
import { useDecisions, decisionsPromptLines } from '../refs/decisions'
import { billTotalSnapshot } from '../sourcing/bill'
import { useShopDrawer } from '../sourcing/shop-drawer-store'

/** W2.4 — the reference text block for this turn: pinned cards always ride along;
 *  retrieval adds the top matches for the directive. Compact, capped, text-only. */
function referenceMatches(directive: string): string[] {
  const cards = useLibrary.getState().cards
  const pinned = cards.filter((c) => c.pinned && c.index)
  const rest = cards.filter((c) => !c.pinned)
  const top = directive ? retrieve(rest, directive, 3) : []
  return [...pinned.map(promptLine), ...top.map((r) => promptLine(r.card))].slice(0, 6)
}

/** The last plain user message in the history — the directive retrieval runs against. */
function lastUserText(history: ResolverMessage[]): string {
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i]
    if (m.role === 'user' && typeof m.content === 'string') return m.content
  }
  return ''
}

/** The selected item id (if the canvas selection is an item), for "this"/"the selected one". */
function selectionItemIds(): string[] {
  const sel = useSelection.getState().selection
  return sel?.kind === 'item' ? [sel.id] : []
}

export type Provider = 'anthropic' | 'gemini' | 'openrouter'

export interface TraceItem { kind: string; label: string; value: string }
export interface ToolCall { name: string; arguments: Record<string, unknown> }
export interface ChatResult {
  trace: TraceItem[]
  tool_calls: ToolCall[]
  message: string | null
  provider: string
}

/** A function tool call in the OpenAI message format the resolver round-trips. */
export interface ToolCallSpec { id: string; type: 'function'; function: { name: string; arguments: string } }

/**
 * One message in the resolver conversation, OpenAI-shaped so the agentic loop can feed the
 * model its own tool calls + their results and let it self-correct. A finished assistant turn
 * is collapsed to a plain `content` summary across turns; only the in-flight loop carries the
 * verbose `tool_calls` / `role:'tool'` pairs (the scene snapshot already encodes the outcome).
 */
export type ResolverMessage =
  | { role: 'user' | 'assistant'; content: string | null; tool_calls?: ToolCallSpec[] }
  | { role: 'tool'; tool_call_id: string; content: string }

/** @deprecated use ResolverMessage. Kept for the non-streaming sendChat signature. */
export interface ChatTurn { role: 'user' | 'assistant'; content: string }

export async function sendChat(history: ChatTurn[], profileId: string, provider: Provider): Promise<ChatResult> {
  const scene = useScene.getState().scene
  const res = await fetch(apiUrl('/api/chat'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...bearerHeader() },
    body: JSON.stringify({
      messages: history,
      profile_id: profileId,
      provider,
      scene: sceneSummary(scene),
      waypoints: buildWaypoints(scene),
      recent_edits: useEditMemory.getState().recent(),
      selection_item_ids: selectionItemIds(),
      can_undo: useUndoStack.getState().canUndo(),
      can_redo: useUndoStack.getState().canRedo(),
    }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.detail ?? `chat failed (${res.status})`)
  }
  return res.json()
}

export interface StreamHandlers {
  onToolCall: (call: ToolCall) => void
  /** A chunk of the reply text as it streams (token-by-token). Append, don't replace. */
  onMessageDelta?: (chunk: string) => void
  /** A whole reply message (non-streaming providers, or a final flush). Replaces. */
  onMessage: (text: string) => void
  onError: (detail: string) => void
}

/**
 * Streaming variant of sendChat. POSTs the same payload to /api/chat/stream and parses the
 * SSE body, invoking handlers as each event arrives — so the UI lights up tool steps at real
 * first-token latency and types the reply out live instead of waiting for the whole batch.
 */
export async function sendChatStream(
  history: ResolverMessage[],
  profileId: string,
  provider: Provider,
  handlers: StreamHandlers,
  model?: string | null,
  attachedRefUrls?: string[],
): Promise<void> {
  // Replay serves a previously RECORDED turn instead of calling the model. The tool calls
  // it emits still run through the ordinary dispatch, so the scene, drawings and bill are
  // computed for real — only the resolver round trip is skipped. See replay.ts.
  const replay = useReplay.getState()
  if (replay.mode === 'replay') {
    const turn = replay.takeTurn()
    if (turn) return replayTurn(turn, handlers, replay.speed)
    // Fixture spent — fall through to the live model rather than stalling the loop.
  }

  const scene = useScene.getState().scene
  const startedAt = Date.now()
  const recorded: ReplayEvent[] = []
  const recording = replay.mode === 'record'

  const res = await fetch(apiUrl('/api/chat/stream'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...bearerHeader() },
    body: JSON.stringify({
      messages: history,
      profile_id: profileId,
      provider,
      model: model ?? null,
      scene: sceneSummary(scene),
      waypoints: buildWaypoints(scene),
      recent_edits: useEditMemory.getState().recent(),
      selection_item_ids: selectionItemIds(),
      can_undo: useUndoStack.getState().canUndo(),
      can_redo: useUndoStack.getState().canRedo(),
      reference_matches: referenceMatches(lastUserText(history)),
      confirmed_decisions: decisionsPromptLines(useDecisions.getState().decisions),
      attached_ref_urls: attachedRefUrls ?? [],
      // Live bill total (finishes + furniture, current grade). The model tallies its own
      // picks blind otherwise and declares a budget met while finishes push the real total
      // over — this is the ground-truth number to hit for "keep it under X".
      bill_egp: Math.round(billTotalSnapshot()),
      // The active target budget (EGP), if the user set one. The model uses this to know a
      // budget is in force and whether the current bill is under it.
      budget_egp: useShopDrawer.getState().targetBudget,
    }),
  })
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.detail ?? `chat failed (${res.status})`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    const frames = buf.split('\n\n')
    buf = frames.pop() ?? '' // keep the trailing partial frame
    for (const frame of frames) {
      const dataLine = frame.split('\n').find((l) => l.startsWith('data:'))
      if (!dataLine) continue
      const json = dataLine.slice('data:'.length).trim()
      if (!json) continue
      let ev: { type: string; name?: string; arguments?: Record<string, unknown>; text?: string; detail?: string }
      try { ev = JSON.parse(json) } catch { continue }
      if (ev.type === 'tool_call' && ev.name) {
        const call = { name: ev.name, arguments: ev.arguments ?? {} }
        if (recording) recorded.push({ type: 'tool_call', call })
        handlers.onToolCall(call)
      } else if (ev.type === 'message_delta' && ev.text) {
        if (recording) recorded.push({ type: 'message_delta', text: ev.text })
        ;(handlers.onMessageDelta ?? handlers.onMessage)(ev.text)
      } else if (ev.type === 'message' && ev.text) {
        if (recording) recorded.push({ type: 'message', text: ev.text })
        handlers.onMessage(ev.text)
      } else if (ev.type === 'error') handlers.onError(ev.detail ?? 'Resolver error')
      // 'done' ends the stream; the loop exits when the reader is done.
    }
  }

  // Recording happens on the way out, so a failed turn is never captured — a fixture should
  // only ever contain a round the resolver actually completed.
  if (recording && recorded.length) {
    useReplay.getState().pushTurn({ events: recorded, durationMs: Date.now() - startedAt })
  }
}

/** Hosted URLs for the references that should steer the look — pinned cards first, then the
 *  most recent. Capped at 3: past that, Nano Banana starts averaging them into mush. Local
 *  seed paths (/refs/*) are skipped — fal can't fetch them. */
function renderReferenceUrls(): string[] {
  const cards = useLibrary.getState().cards
  const hosted = (c: { src: string }) => /^https?:\/\//.test(c.src)
  const pinned = cards.filter((c) => c.pinned && hosted(c))
  const rest = cards.filter((c) => !c.pinned && hosted(c)).sort((a, b) => b.addedAt - a.addedAt)
  return [...pinned, ...rest].slice(0, 3).map((c) => c.src)
}

/**
 * Render the current view photoreal (W5).
 *
 * The viewport capture is the load-bearing input: it carries the geometry, the camera and
 * every furniture placement, so the render shows the apartment that was actually specified
 * and priced rather than a plausible different one. Capture → upload → the backend hands it
 * to nano-banana-2/edit as the base image.
 *
 * If either the capture or its upload fails, this falls back to the text-only path (a
 * pretty, unfaithful room) rather than failing the render outright — a demo that degrades
 * beats a demo that throws. `mode` in the response says which path ran.
 */
export async function renderScene(profileId: string, viewWaypoint?: string | null): Promise<string> {
  // Render only makes sense from a walked-in, first-person view: the capture is the structure,
  // and an orbit/dollhouse capture photorealizes into a confusing bird's-eye. Require walking
  // into a space first. (Orbit/dollhouse rendering is a later, separate flow.)
  if (useCameraRig.getState().mode !== 'firstperson') {
    throw new Error(
      'Walk into a room and frame the shot first — render turns the view you’re looking at into a photo, so it needs a first-person view, not the orbit/dollhouse one.',
    )
  }
  // A pinned frame short-circuits the model. It can only have got there by being generated
  // by this same pipeline and then pinned, so nothing is invented — what is skipped is the
  // 20-second round trip, which is not something to spend mid-take. See canned-renders.ts.
  const here = cameraScenePos()
  const room = here ? zoneNodeForPoint(useScene.getState().scene.zones, here)?.id ?? null : null
  const canned = useCannedRenders.getState().take(room)
  if (canned) {
    // A beat of latency: an instant render reads as a stock image rather than as work.
    await new Promise((r) => setTimeout(r, 900))
    return canned
  }

  const scene = useScene.getState().scene
  const view = viewWaypoint ? resolveView(buildWaypoints(scene), viewWaypoint) : null

  // A selection ring or hover label baked into the capture would come back as a glowing
  // ellipse on the floor of the "photograph". Clear it before reading the frame.
  useSelection.getState().clear()
  await new Promise(requestAnimationFrame)

  let viewportImageUrl: string | null = null
  const blob = await captureViewport()
  if (blob) viewportImageUrl = await uploadRefImage(blob)

  // Async job path: the render runs off the backend request thread; we poll to completion.
  // Same result (a durable image URL), no blocked worker — see jobs/client.ts.
  return runRenderJob({
    description: renderDescription(scene),
    profile_id: profileId,
    view_hint: view?.description ?? null,
    viewport_image_url: viewportImageUrl,
    reference_urls: viewportImageUrl ? renderReferenceUrls() : [],
  })
}
