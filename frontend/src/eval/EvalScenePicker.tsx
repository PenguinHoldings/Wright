/**
 * Eval scene browser — load any generated design into the live viewport and fly around it.
 *
 * WHY THIS EXISTS. Comparing designs from static captures does not work: the render-faithful
 * frame is first-person, so half the furniture is behind the camera, and every attempt to
 * frame the whole room from orbit either lands a metre off the window wall or pulls back far
 * enough that the near walls occlude the floor. An arrangement has to be judged by moving
 * around it. So instead of guessing a camera, this hands the real viewport over: pick a run,
 * it becomes the scene, and the ordinary orbit/walk controls do the rest.
 *
 * Scenes come from `public/eval-scenes/`, written by `scripts/export-eval-scenes.mjs` after a
 * generation run. Dev-gated: this is a reviewing tool and must never appear in the product.
 */
import { useEffect, useRef, useState } from 'react'
import { useScene } from '../scene/store'
import { useSelection } from '../scene/selection'
import { useUndoStack } from '../scene/undo-stack'
import type { Scene } from '../scene/types'

interface Entry {
  id: string
  reference: string
  model: string
  pieces: number
  names: string[]
}

const shortModel = (m: string) =>
  m.replace('openai/gpt-5.6-', '').replace('z-ai/', '').replace('qwen/qwen', 'qwen').replace(':free', '')

export function EvalScenePicker() {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const loadRef = useRef<((e: Entry) => Promise<void>) | null>(null)

  useEffect(() => {
    fetch('/eval-scenes/index.json')
      .then((r) => (r.ok ? r.json() : []))
      .then(setEntries)
      .catch(() => setEntries([]))
  }, [])

  // Step through the runs with [ and ], so comparing two arrangements is a keypress rather
  // than a menu round-trip. Same-reference designs sit next to each other in the list, so
  // stepping lands on the next model's take on the SAME photo — which is the comparison.
  useEffect(() => {
    if (!entries?.length) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== '[' && ev.key !== ']') return
      const el = document.activeElement
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el as HTMLElement)?.isContentEditable) return
      const i = entries.findIndex((e) => e.id === active)
      const next = ev.key === ']' ? (i + 1) % entries.length : (i - 1 + entries.length) % entries.length
      void loadRef.current?.(entries[next])
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [entries, active])

  if (!entries || entries.length === 0) return null

  const load = async (e: Entry) => {
    setBusy(true)
    try {
      const res = await fetch(`/eval-scenes/${e.id}.json`)
      const { scene } = (await res.json()) as { scene: Scene }
      // Replace wholesale, and clear the stores the scene does not own. A stale selection
      // would leave the gizmo attached to an item that no longer exists.
      useSelection.getState().clear()
      useUndoStack.getState().clear()
      useScene.setState({ scene })
      setActive(e.id)
    } finally {
      setBusy(false)
    }
  }

  loadRef.current = load

  const byReference = new Map<string, Entry[]>()
  for (const e of entries) {
    const list = byReference.get(e.reference) ?? []
    list.push(e)
    byReference.set(e.reference, list)
  }

  return (
    <div className="absolute left-4 top-4 z-20 w-[280px] text-[11.5px]">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between rounded-lg border border-hairline bg-panel px-3 py-1.5 text-ink shadow-sm hover:border-line"
      >
        <span className="font-medium">
          {active ? active.replace('__', ' · ') : `Eval scenes (${entries.length})`}
        </span>
        <span className="font-data text-[10px] text-mute">[ ]</span>
        <span className="text-mute">{open ? '▾' : '▸'}</span>
      </button>

      {open && (
        <div className="mt-1 max-h-[62vh] overflow-y-auto rounded-lg border border-hairline bg-panel p-1 shadow-md">
          {[...byReference.entries()].map(([reference, list]) => (
            <div key={reference} className="mb-1.5 last:mb-0">
              <div className="px-2 py-1 text-[10px] uppercase tracking-[.12em] text-brass">
                {reference}
              </div>
              {list.map((e) => (
                <button
                  key={e.id}
                  onClick={() => load(e)}
                  disabled={busy}
                  title={e.names.join('\n')}
                  className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left transition-colors ${
                    active === e.id ? 'bg-inset text-ink' : 'text-ink-soft hover:bg-inset hover:text-ink'
                  }`}
                >
                  <span>{shortModel(e.model)}</span>
                  <span className="font-data text-[10.5px] text-mute">{e.pieces}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
