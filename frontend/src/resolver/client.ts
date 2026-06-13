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
    }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.detail ?? `chat failed (${res.status})`)
  }
  return res.json()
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
