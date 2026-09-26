'use client'

/**
 * Photoreal renders of the current design: capture the exact 3D frame → upload → render job
 * (FAL, with the look's render style) → durable image. Kept per device until accounts (M7).
 */
import { renderBrief, type Design } from '@wright/engine'
import { create } from 'zustand'

export interface RenderItem {
  id: string
  roomId: string
  url: string
  /** 'viewport' = photoreal from the capture; 'capture' = the 3D frame (rendering not configured). */
  mode: string
  lookId: string
  planId: string
  createdAt: number
}

const KEY = 'wright.renders.v1'
const load = (): RenderItem[] => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as RenderItem[] } catch { return [] }
}

interface RendersState {
  items: RenderItem[]
  pending: Record<string, boolean>
  error: string | null
  hydrate: () => void
  render: (design: Design, roomId: string, capture: () => Promise<Blob>) => Promise<RenderItem | null>
}

export const useRenders = create<RendersState>((set, get) => ({
  items: [],
  pending: {},
  error: null,
  hydrate: () => set({ items: load() }),
  render: async (design, roomId, capture) => {
    set((s) => ({ pending: { ...s.pending, [roomId]: true }, error: null }))
    try {
      const blob = await capture()
      const form = new FormData()
      form.append('file', blob, 'capture.webp')
      const up = await fetch('/api/refs/upload', { method: 'POST', body: form })
      if (!up.ok) throw new Error('Could not upload the capture.')
      const { url } = (await up.json()) as { url: string }
      const brief = renderBrief(design, roomId)
      const job = await fetch('/api/jobs/render', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: brief.description, look_id: brief.lookId, render_style: brief.style, viewport_image_url: url, view_hint: `A view of the ${roomId.replace(/-/g, ' ')}.` }),
      })
      if (job.status === 429) throw new Error('Daily render limit reached — try again tomorrow.')
      if (!job.ok) throw new Error('The render service is unavailable.')
      let body = (await job.json()) as { id: string; status: string; result: { image_url: string; mode: string } | null; error: string | null }
      for (let i = 0; i < 90 && body.status !== 'done' && body.status !== 'failed'; i++) {
        await new Promise((r) => setTimeout(r, 2000))
        body = await (await fetch(`/api/jobs/${body.id}`)).json()
      }
      if (body.status !== 'done' || !body.result) throw new Error(body.error ?? 'The render did not finish.')
      const item: RenderItem = { id: body.id, roomId, url: body.result.image_url, mode: body.result.mode, lookId: design.look, planId: design.plan, createdAt: Date.now() }
      const items = [item, ...get().items].slice(0, 40)
      try { localStorage.setItem(KEY, JSON.stringify(items)) } catch { /* storage full */ }
      set({ items })
      return item
    } catch (err) {
      set({ error: (err as Error).message })
      return null
    } finally {
      set((s) => ({ pending: { ...s.pending, [roomId]: false } }))
    }
  },
}))
