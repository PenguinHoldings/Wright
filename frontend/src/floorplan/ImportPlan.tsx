/**
 * Bring in an AutoCAD plan: choose the file, check what was read, start designing.
 *
 * Reading a drawing is never certain, so this shows the result before anything is built and asks
 * for the two things that ruin a design if wrong: the size, and which lines are walls.
 */
import { useEffect, useRef, useState } from 'react'
import { track } from '../analytics/track'
import { CadFile, type CadResult } from './cad-client'
import { startPlanProject } from './start'
import PlanCanvas from './PlanCanvas'
import { INPUT, viewOf, type Selection } from './view'
import { boundsOf, dist, planArea, type Plan, type PlanOpeningType } from './plan'
import { Chip, Field, Metres, PlanScreen, PrimaryButton, RoomFields } from './ui'

export default function ImportPlan({ onClose }: { onClose: () => void }) {
  const cad = useRef<CadFile | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [result, setResult] = useState<CadResult | null>(null)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [which, setWhich] = useState(0)
  const [selection, setSelection] = useState<Selection>(null)
  const [busy, setBusy] = useState<'reading' | 'building' | null>(null)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)

  useEffect(() => () => cad.current?.close(), [])

  const show = (r: CadResult, index = 0) => {
    setResult(r)
    setWhich(index)
    setPlan(r.plans[index] ?? null)
    setSelection(null)
  }

  const run = async (work: () => Promise<CadResult>) => {
    setBusy('reading')
    setError('')
    try {
      const r = await work()
      show(r)
      return r
    } catch (err) {
      setError((err as Error).message)
      return null
    } finally {
      setBusy(null)
    }
  }

  const choose = async (file: File | undefined) => {
    if (!file) return
    setFileName(file.name.replace(/\.(dwg|dxf)$/i, ''))
    setResult(null)
    setPlan(null)
    cad.current?.close()
    cad.current = new CadFile()
    const reader = cad.current
    const r = await run(() => reader.open(file))
    track('plan_imported', { ok: !!r?.plans.length, rooms: r?.plans[0]?.rooms.length ?? 0 })
  }

  const redetect = (o: { wallLayers?: string[]; metresPerUnit?: number }) => {
    if (!result) return
    void run(() => cad.current!.detect({ wallLayers: result.wallLayers, ...o }))
  }

  const build = async () => {
    if (!plan || busy) return
    setBusy('building')
    const name = fileName || 'Imported plan'
    await startPlanProject(plan, name)
    onClose()
  }

  if (!result) {
    return (
      <PlanScreen
        title="Import a floor plan"
        onClose={onClose}
        canvas={
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); void choose(e.dataTransfer.files[0]) }}
            className={`grid h-full place-items-center rounded-xl border border-dashed p-6 text-center ${dragging ? 'border-brass bg-gold-wash' : 'border-line bg-panel'}`}
          >
            <div className="max-w-[360px]">
              <div className="text-[18px] font-semibold tracking-tight">{busy ? 'Reading your plan…' : 'Choose an AutoCAD file'}</div>
              <p className="mt-2 text-[13px] leading-relaxed text-mute">
                DWG or DXF. Wright finds the walls, rooms, doors and windows, and you check them before you start.
              </p>
              {error && <p role="alert" className="mt-4 rounded-lg bg-gold-wash p-3 text-left text-[13px] leading-relaxed text-ink">{error}</p>}
              <div className="mt-5"><PrimaryButton disabled={!!busy} onClick={() => picker.current?.click()}>Choose file</PrimaryButton></div>
            </div>
            {/* No `accept`: phones grey out .dwg files when it is set. The reader checks the file itself. */}
            <input ref={picker} type="file" data-testid="cad-file" className="hidden" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = '' }} />
          </div>
        }
        panel={<p className="text-[13px] leading-relaxed text-mute">The file is read on this device. Only the plan you keep is saved to your project.</p>}
        footer={<span />}
      />
    )
  }

  const room = selection?.kind === 'room' ? plan?.rooms.find((r) => r.id === selection.id) : undefined
  const opening = selection?.kind === 'opening' ? plan?.openings.find((o) => o.id === selection.id) : undefined
  const wall = selection?.kind === 'wall' ? plan?.walls.find((w) => w.id === selection.id) : undefined
  const toCheck = plan?.rooms.filter((r) => r.guessed) ?? []

  const setType = (type: PlanOpeningType) => plan && opening &&
    setPlan({ ...plan, openings: plan.openings.map((o) => (o.id === opening.id ? { ...o, type, guessed: false } : o)) })
  const addTo = (type: PlanOpeningType) => {
    if (!plan || !wall) return
    const len = dist(wall.a, wall.b)
    const width = Math.min(type === 'window' ? 1.4 : 0.9, len - 0.2)
    const id = `opening-new-${Date.now()}`
    setPlan({ ...plan, openings: [...plan.openings, { id, wallId: wall.id, type, width, position: 0.5 }] })
    setSelection({ kind: 'opening', id })
  }

  const [x0, y0, x1, y1] = plan ? boundsOf(plan.walls.flatMap((w) => [w.a, w.b])) : [0, 0, 0, 0]
  // Resizing scales the plan on screen, so names and doors already corrected are kept.
  const rescale = (width: number) => {
    if (!plan) return
    const k = width / (x1 - x0)
    const by = ([x, y]: [number, number]): [number, number] => [x * k, y * k]
    setPlan({
      rooms: plan.rooms.map((r) => ({ ...r, polygon: r.polygon.map(by) })),
      walls: plan.walls.map((w) => ({ ...w, a: by(w.a), b: by(w.b) })),
      openings: plan.openings.map((o) => ({ ...o, width: o.width * k })),
    })
  }

  const layerPicker = (
    <div>
      <div className="text-[13px] font-medium">Wall layers</div>
      <p className="mt-1 text-[12px] leading-relaxed text-mute">Tick the layers the walls are drawn on. Changing these reads the plan again.</p>
      <div className="mt-2 max-h-[220px] overflow-y-auto">
        {result.layers.map((l) => {
          const checked = result.wallLayers.includes(l)
          return (
            <label key={l} className="flex min-h-10 items-center gap-2.5 text-[13px] md:min-h-8">
              <input type="checkbox" checked={checked} disabled={!!busy} className="h-4 w-4 accent-brass"
                onChange={() => redetect({ wallLayers: checked ? result.wallLayers.filter((x) => x !== l) : [...result.wallLayers, l] })} />
              <span className="truncate">{l}</span>
            </label>
          )
        })}
      </div>
    </div>
  )

  return (
    <PlanScreen
      title={fileName || 'Imported plan'}
      onClose={onClose}
      canvas={plan ? (
        <PlanCanvas plan={plan} view={viewOf(plan)} selection={selection} onSelect={setSelection} flagged={new Set(toCheck.map((r) => r.id))} />
      ) : (
        <div className="grid h-full place-items-center p-6 text-center">
          <div className="max-w-[340px]">
            <div className="text-[17px] font-semibold tracking-tight">We could not find rooms in this drawing</div>
            <p className="mt-2 text-[13px] leading-relaxed text-mute">
              {Object.keys(result.unread).some((k) => k.startsWith('AEC')) || !result.layers.length
                ? 'Its walls are AutoCAD Architecture objects. In AutoCAD, run EXPORTTOAUTOCAD, then import the file it makes.'
                : 'Tick the layers the walls are on, or choose another file.'}
            </p>
          </div>
        </div>
      )}
      panel={
        <div className="space-y-5">
          {room && plan ? (
            <RoomFields name={room.name} category={room.category} onChange={(p) => setPlan({ ...plan, rooms: plan.rooms.map((r) => (r.id === room.id ? { ...r, ...p, guessed: false } : r)) })} />
          ) : opening && plan ? (
            <div>
              <div className="mb-2 text-[13px] font-medium">{opening.guessed ? 'Nothing is drawn in this gap. What is it?' : 'This opening is'}</div>
              <div className="flex flex-wrap gap-1.5">
                <Chip active={opening.type === 'door'} onClick={() => setType('door')}>Door</Chip>
                <Chip active={opening.type === 'window'} onClick={() => setType('window')}>Window</Chip>
                <Chip active={opening.type === 'open'} onClick={() => setType('open')}>Open gap</Chip>
                <Chip onClick={() => { setPlan({ ...plan, openings: plan.openings.filter((o) => o.id !== opening.id) }); setSelection(null) }}>Solid wall</Chip>
              </div>
              <p className="mt-2 font-data text-[12px] text-mute">{opening.width.toFixed(2)} m wide</p>
            </div>
          ) : wall ? (
            <div>
              <div className="mb-2 text-[13px] font-medium">Add to this wall</div>
              <div className="flex gap-1.5">
                <Chip onClick={() => addTo('door')}>Door</Chip>
                <Chip onClick={() => addTo('window')}>Window</Chip>
              </div>
              <p className="mt-2 font-data text-[12px] text-mute">{dist(wall.a, wall.b).toFixed(2)} m long</p>
            </div>
          ) : plan ? (
            <>
              {result.plans.length > 1 && (
                <Field label="This file has more than one plan">
                  <select value={which} onChange={(e) => show(result, Number(e.target.value))} className={INPUT}>
                    {result.plans.map((p, i) => <option key={i} value={i}>Plan {i + 1}: {p.rooms.length} rooms, {Math.round(planArea(p))} m²</option>)}
                  </select>
                </Field>
              )}
              <div>
                <div className="text-[13px] font-medium">Is the size right?</div>
                <p className="mb-2 mt-1 text-[12px] leading-relaxed text-mute">Check it against a dimension you know. If it is off, type the true overall width.</p>
                <div className="grid grid-cols-2 gap-2">
                  <Metres label="Overall width (m)" value={x1 - x0} min={1} max={500} onCommit={rescale} />
                  <Field label="Depth (m)"><div className="flex h-10 items-center font-data text-[13px]">{(y1 - y0).toFixed(2)}</div></Field>
                </div>
              </div>
              <p className="text-[12px] leading-relaxed text-mute">Tap a room to rename it. Tap a door, a window or a wall to change it.</p>
              <details>
                <summary className="cursor-pointer text-[13px] text-brass">Walls missing or wrong?</summary>
                <div className="mt-3">{layerPicker}</div>
              </details>
            </>
          ) : layerPicker}
          {error && <p role="alert" className="rounded-lg bg-gold-wash p-3 text-[13px]">{error}</p>}
        </div>
      }
      footer={
        <>
          <div className="min-w-0 text-[12.5px] leading-snug text-ink-soft">
            {busy === 'reading' ? 'Reading your plan…' : plan
              ? <>{plan.rooms.length} rooms, <span className="font-data">{Math.round(planArea(plan))} m²</span>{toCheck.length > 0 && <span className="block text-brass">Check what {toCheck.length === 1 ? '1 room is' : `${toCheck.length} rooms are`} for (name in brown)</span>}</>
              : <button onClick={() => { setResult(null); setError('') }} className="h-10 text-brass">Choose another file</button>}
          </div>
          <PrimaryButton disabled={!plan || !!busy} onClick={() => void build()}>{busy === 'building' ? 'Building…' : 'Design this plan'}</PrimaryButton>
        </>
      }
    />
  )
}
