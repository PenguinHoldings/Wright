/**
 * OpeningsEditor — direct editing of the doors & windows on the selected wall (pillar A).
 *
 * Openings used to be frozen at generation time; this panel (shown inside MaterialPicker when a
 * wall is selected) lets the designer add, slide, resize and delete them to match a real space.
 * Every edit routes through the same openings helpers the chat tools use, so "does it fit?" is
 * answered one way and an illegal edit simply doesn't apply.
 */
import { useScene } from '../scene/store'
import { useUndoStack } from '../scene/undo-stack'
import { makeOpening, openingsOnWall, openingFits, clampOpeningPosition, wallLength } from '../scene/openings'
import type { OpeningNode } from '../scene/types'

export default function OpeningsEditor({ wallId }: { wallId: string }) {
  const scene = useScene((s) => s.scene)
  const wall = scene.walls.find((w) => w.id === wallId)
  if (!wall) return null

  const list = openingsOnWall(scene.openings, wallId)
  const L = wallLength(wall)

  const withUndo = (fn: () => void) => {
    useUndoStack.getState().begin()
    fn()
    useUndoStack.getState().commit()
  }

  const canAdd = (type: 'door' | 'window') => makeOpening(type, wall, scene.openings) != null

  const add = (type: 'door' | 'window') =>
    withUndo(() => {
      const o = makeOpening(type, wall, useScene.getState().scene.openings)
      if (o) useScene.getState().addOpening(o)
    })

  const remove = (o: OpeningNode) => withUndo(() => useScene.getState().removeOpening(o.id))

  // Live position drag: one undo step for the whole gesture (begin on pointer-down, commit up).
  const dragPos = (o: OpeningNode, p: number) => {
    const pos = clampOpeningPosition(wall, o.width, p)
    if (openingFits(scene.walls.find((w) => w.id === wallId)!, useScene.getState().scene.openings, { position: pos, width: o.width }, o.id)) {
      useScene.getState().updateOpening(o.id, { position: pos })
    }
  }

  const setWidth = (o: OpeningNode, raw: number) => {
    const width = Math.max(0.3, Math.min(L, raw))
    const pos = clampOpeningPosition(wall, width, o.position)
    if (openingFits(wall, scene.openings, { position: pos, width }, o.id)) {
      withUndo(() => useScene.getState().updateOpening(o.id, { width, position: pos }))
    }
  }
  const setHeight = (o: OpeningNode, raw: number) =>
    withUndo(() => useScene.getState().updateOpening(o.id, { height: Math.max(0.3, Math.min(wall.height, raw)) }))
  const setSill = (o: OpeningNode, raw: number) =>
    withUndo(() => useScene.getState().updateOpening(o.id, { sill: Math.max(0, Math.min(wall.height - 0.3, raw)) }))

  return (
    <div className="mt-3 border-t border-hairline pt-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[12px] font-medium text-ink-soft">Doors &amp; windows</span>
        <div className="flex gap-1">
          <AddButton label="+ Window" disabled={!canAdd('window')} onClick={() => add('window')} />
          <AddButton label="+ Door" disabled={!canAdd('door')} onClick={() => add('door')} />
        </div>
      </div>

      {list.length === 0 ? (
        <p className="text-[11px] leading-relaxed text-mute">None on this wall. Add one to match your space.</p>
      ) : (
        <div className="space-y-2.5">
          {list.map((o) => (
            <div key={o.id} className="rounded-lg border border-hairline bg-inset/40 p-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11.5px] font-medium capitalize text-ink">{o.type}</span>
                <button
                  onClick={() => remove(o)}
                  className="rounded px-1.5 py-0.5 text-[12px] text-mute transition-colors hover:bg-panel hover:text-ink"
                  aria-label={`Remove ${o.type}`}
                  title="Remove"
                >
                  ✕
                </button>
              </div>

              {/* Position along the wall — one undo step per drag. */}
              <label className="mb-1.5 block">
                <span className="mb-0.5 flex items-center justify-between text-[10.5px] text-mute">
                  <span>Position</span>
                  <span className="font-data">{(o.position * L).toFixed(2)} m</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.005}
                  value={o.position}
                  onPointerDown={() => useUndoStack.getState().begin()}
                  onChange={(e) => dragPos(o, Number(e.target.value))}
                  onPointerUp={() => useUndoStack.getState().commit()}
                  className="h-1 w-full cursor-pointer accent-brass"
                />
              </label>

              <div className="flex gap-2">
                <NumField label="Width" value={o.width} step={0.1} onCommit={(v) => setWidth(o, v)} />
                <NumField label="Height" value={o.height} step={0.1} onCommit={(v) => setHeight(o, v)} />
                {o.type === 'window' && (
                  <NumField label="Sill" value={o.sill ?? 0.9} step={0.05} onCommit={(v) => setSill(o, v)} />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function AddButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={disabled ? 'No clear space left on this wall' : label}
      className="rounded-md border border-line bg-panel px-2 py-1 text-[11px] text-ink-soft transition-colors hover:border-brass hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:text-ink-soft"
    >
      {label}
    </button>
  )
}

/** A compact metric input that commits on blur / Enter (not every keystroke). */
function NumField({ label, value, step, onCommit }: { label: string; value: number; step: number; onCommit: (v: number) => void }) {
  return (
    <label className="flex-1">
      <span className="mb-0.5 block text-[10.5px] text-mute">{label}</span>
      <input
        type="number"
        defaultValue={value.toFixed(2)}
        key={value} // reset the uncontrolled field when the value changes elsewhere
        step={step}
        min={0}
        onBlur={(e) => onCommit(Number(e.target.value))}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
        className="w-full rounded border border-hairline bg-panel px-1.5 py-1 font-data text-[11.5px] text-ink outline-none focus:border-brass"
      />
    </label>
  )
}
