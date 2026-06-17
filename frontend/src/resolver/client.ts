/**
 * Resolver client — talks to the stateless backend.
 *
 * Every chat call ships a fresh scene snapshot + the derived waypoint registry, so the
 * Resolver always reasons over the live source of truth. Every render ships a faithful
 * description serialized from the current scene.
 */
import { useScene } from '../scene/store'
import { sceneSummary, renderDescription } from '../scene/serialize'
import { buildWaypoints, resolveView } from '../scene/waypoints'
import { useEditMemory } from '../scene/edit-memory'
import { useSelection } from '../scene/selection'
import { useUndoStack } from '../scene/undo-stack'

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

export interface ChatTurn { role: 'user' | 'assistant'; content: string }

export async function sendChat(history: ChatTurn[], profileId: string, provider: Provider): Promise<ChatResult> {
  const scene = useScene.getState().scene
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
  onMessage: (text: string) => void
  onError: (detail: string) => void
}

/**
 * Streaming variant of sendChat. POSTs the same payload to /api/chat/stream and parses the
 * SSE body, invoking handlers as each event arrives — so the UI lights up tool steps at real
 * first-token latency instead of waiting for the whole batch (and the old fake stagger).
 */
export async function sendChatStream(
  history: ChatTurn[],
  profileId: string,
  provider: Provider,
  handlers: StreamHandlers,
): Promise<void> {
  const scene = useScene.getState().scene
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
      if (ev.type === 'tool_call' && ev.name) handlers.onToolCall({ name: ev.name, arguments: ev.arguments ?? {} })
      else if (ev.type === 'message' && ev.text) handlers.onMessage(ev.text)
      else if (ev.type === 'error') handlers.onError(ev.detail ?? 'Resolver error')
      // 'done' ends the stream; the loop exits when the reader is done.
    }
  }
}

export async function renderScene(profileId: string, viewWaypoint?: string | null): Promise<string> {
  const scene = useScene.getState().scene
  const view = viewWaypoint ? resolveView(buildWaypoints(scene), viewWaypoint) : null
  const res = await fetch('/api/render', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      description: renderDescription(scene),
      profile_id: profileId,
      view_hint: view?.description ?? null,
    }),
  })
  if (!res.ok) throw new Error(`render failed (${res.status})`)
  const data = await res.json()
  return data.image_url as string
}
