/**
 * Room builder (Stage D) — the honest "start from your space" flow. Enter each room's size;
 * buildScene lays out real walls/doors/windows and starts a fresh project from it. Replaces
 * the faked floor-plan import.
 */
import { useState } from 'react'
import { buildScene, type RoomSpec } from './build-rooms'
import { useProjects } from '../projects/store'
import { useView } from '../app-view'

const CATEGORIES = ['living', 'bedroom', 'kitchen', 'bathroom', 'hallway', 'office']

export default function RoomBuilder({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('My space')
  const [rooms, setRooms] = useState<RoomSpec[]>([
    { name: 'Living room', category: 'living', width: 5, length: 4 },
  ])
  const [busy, setBusy] = useState(false)

  const update = (i: number, patch: Partial<RoomSpec>) =>
    setRooms((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)))
  const add = () =>
    setRooms((rs) => [...rs, { name: `Room ${rs.length + 1}`, category: 'bedroom', width: 3, length: 3 }])
  const remove = (i: number) => setRooms((rs) => rs.filter((_, idx) => idx !== i))

  const build = async () => {
    if (rooms.length === 0 || busy) return
    setBusy(true)
    await useProjects.getState().startProject(buildScene(rooms, name), name)
    setBusy(false)
    useView.getState().setView('workspace')
    onClose()
  }

  const input = 'rounded-lg border border-hairline bg-panel px-2.5 py-1.5 text-[13px] text-ink outline-none focus:border-brass'

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/30 p-4" onClick={onClose}>
      <div
        className="w-full max-w-[560px] rounded-2xl border border-hairline bg-panel p-6 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-1 text-[18px] font-semibold tracking-tight">Build your rooms</div>
        <div className="mb-5 text-[13px] leading-relaxed text-mute">
          Enter each room's size — we lay out the walls, doors and windows. No floor plan needed.
        </div>

        <label className="mb-1 block text-[10.5px] uppercase tracking-wide text-mute">Project name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} className={`mb-4 w-full ${input}`} />

        <div className="mb-3 flex flex-col gap-2">
          {rooms.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                value={r.name}
                onChange={(e) => update(i, { name: e.target.value })}
                placeholder="Room"
                className={`flex-1 ${input}`}
              />
              <select
                value={r.category}
                onChange={(e) => update(i, { category: e.target.value })}
                className="rounded-lg border border-hairline bg-panel px-2 py-1.5 text-[12.5px] text-ink-soft outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                step={0.5}
                value={r.width}
                title="width (m)"
                onChange={(e) => update(i, { width: Number(e.target.value) })}
                className="w-16 rounded-lg border border-hairline bg-panel px-2 py-1.5 font-data text-[12.5px] text-ink outline-none focus:border-brass"
              />
              <span className="text-[12px] text-mute">×</span>
              <input
                type="number"
                min={1}
                step={0.5}
                value={r.length}
                title="length (m)"
                onChange={(e) => update(i, { length: Number(e.target.value) })}
                className="w-16 rounded-lg border border-hairline bg-panel px-2 py-1.5 font-data text-[12.5px] text-ink outline-none focus:border-brass"
              />
              <span className="text-[11px] text-mute">m</span>
              <button
                onClick={() => remove(i)}
                disabled={rooms.length === 1}
                title="Remove room"
                className="grid h-7 w-7 place-items-center rounded-md text-[16px] text-mute transition-colors hover:bg-inset hover:text-ink disabled:opacity-30"
              >
                ×
              </button>
            </div>
          ))}
        </div>

        <button onClick={add} className="mb-5 text-[12.5px] text-brass hover:underline">
          + Add room
        </button>

        <div className="flex items-center justify-end gap-2">
          <button onClick={onClose} className="rounded-lg px-3 py-2 text-[13px] text-ink-soft transition-colors hover:bg-inset">
            Cancel
          </button>
          <button
            onClick={() => void build()}
            disabled={busy}
            className="rounded-lg bg-brass px-4 py-2 text-[13.5px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Building…' : 'Build space'}
          </button>
        </div>
      </div>
    </div>
  )
}
