/**
 * Replay controls — dev-only chrome for capturing and re-running a demo take (replay.ts).
 *
 * Deliberately behind `?dev`: this must never appear in the film. What it is for is the
 * half hour before filming — record a run you like, then replay that exact run as many
 * times as it takes to get the camera work right, without paying the round trip or
 * risking the model choosing differently.
 */
import { useReplay, exportFixture, type ReplayFixture } from '../resolver/replay'
import { useCannedRenders } from './canned-renders'
import { useRenders } from './renders'
import { useScene } from '../scene/store'

export default function ReplayBar() {
  const mode = useReplay((s) => s.mode)
  const setMode = useReplay((s) => s.setMode)
  const speed = useReplay((s) => s.speed)
  const setSpeed = useReplay((s) => s.setSpeed)
  const fixture = useReplay((s) => s.fixture)
  const cursor = useReplay((s) => s.cursor)
  const reset = useReplay((s) => s.reset)
  const setFixture = useReplay((s) => s.setFixture)

  const turns = fixture?.turns.length ?? 0

  const gallery = useRenders((s) => s.renders)
  const pins = useCannedRenders((s) => s.pins)
  const cannedOn = useCannedRenders((s) => s.enabled)
  const pinRenders = useCannedRenders((s) => s.pinAll)
  const tagPin = useCannedRenders((s) => s.tag)
  const clearCanned = useCannedRenders((s) => s.clear)
  const setCannedOn = useCannedRenders((s) => s.setEnabled)
  const zones = useScene((s) => s.scene.zones)

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportFixture()], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `wright-take-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const load = (file: File) => {
    const r = new FileReader()
    r.onload = () => {
      try {
        setFixture(JSON.parse(String(r.result)) as ReplayFixture)
      } catch {
        /* a malformed fixture is better ignored than crashed on */
      }
    }
    r.readAsText(file)
  }

  return (
    <div className="absolute bottom-4 right-4 flex items-center gap-2 rounded-lg border border-hairline bg-panel px-2 py-1.5 text-[11.5px] shadow-sm">
      <span className="font-data text-mute">replay</span>
      {(['off', 'record', 'replay'] as const).map((m) => (
        <button
          key={m}
          onClick={() => setMode(m)}
          title={m === 'record' ? 'Capture the next run (discards the current take)' : undefined}
          className={`rounded-md px-2 py-1 transition-colors ${
            mode === m ? 'bg-ink text-white' : 'text-ink-soft hover:text-ink'
          }`}
        >
          {m}
        </button>
      ))}

      <span className="font-data text-mute">
        {turns ? `${mode === 'replay' ? `${cursor}/` : ''}${turns} turn${turns === 1 ? '' : 's'}` : 'empty'}
      </span>

      {mode === 'replay' && (
        <label className="flex items-center gap-1 text-mute" title="0 = instant, 1 = original pacing">
          <input
            type="range" min={0} max={1} step={0.1} value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="h-1 w-16 accent-brass"
          />
          <span className="font-data w-6">{speed.toFixed(1)}×</span>
        </label>
      )}

      {turns > 0 && (
        <>
          <button onClick={reset} className="text-ink-soft hover:text-ink" title="Rewind to the first turn">rewind</button>
          <button onClick={download} className="text-brass hover:text-brass-deep">save</button>
        </>
      )}
      {/* Canned renders: pin the frames already in the gallery so Render serves those
          instantly instead of paying 20 s and $0.12 mid-take. Survives Reset, which the
          live gallery deliberately does not. */}
      <span className="ml-1 border-l border-hairline pl-2 font-data text-mute">renders</span>
      {pins.length > 0 ? (
        <>
          <button
            onClick={() => setCannedOn(!cannedOn)}
            title={`${pins.length} pinned — click to ${cannedOn ? 'go live' : 'serve pinned'}`}
            className={`rounded-md px-2 py-1 transition-colors ${cannedOn ? 'bg-ink text-white' : 'text-ink-soft hover:text-ink'}`}
          >
            {cannedOn ? `pinned ${pins.length}` : 'live'}
          </button>
          {/* One selector per pin: which room does this frame belong to. Untagged pins stay
              wildcards and rotate, which is the right behaviour for a single hero render but
              wrong the moment the demo walks through more than one room. */}
          {pins.map((p, i) => (
            <select
              key={p.url}
              value={p.zoneId ?? ''}
              onChange={(e) => tagPin(i, e.target.value || null)}
              title={p.url}
              className="rounded border border-hairline bg-inset px-1 py-0.5 text-[10.5px] text-ink-soft"
            >
              <option value="">any</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          ))}
          <button onClick={clearCanned} className="text-mute hover:text-ink" title="Forget the pinned renders">unpin</button>
        </>
      ) : (
        <button
          onClick={() => pinRenders(gallery.map((r) => r.url))}
          disabled={gallery.length === 0}
          title={gallery.length ? `Pin the ${gallery.length} render(s) in the gallery` : 'Render something first'}
          className="rounded-md px-2 py-1 text-ink-soft transition-colors hover:text-ink disabled:text-mute/50"
        >
          pin {gallery.length || ''}
        </button>
      )}

      <label className="cursor-pointer text-ink-soft hover:text-ink">
        load
        <input
          type="file" accept="application/json" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f) }}
        />
      </label>
    </div>
  )
}
