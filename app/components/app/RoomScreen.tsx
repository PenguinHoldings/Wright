'use client'

/**
 * Your room (branch `app`, design A3): the 3D edge to edge, plan-style callouts on the main pieces
 * (tap one to swap it), and a paper panel with what the designer is doing or what it did — share
 * it, make it real, or say what to change.
 */
import { focusScene, plan as getPlan, SLOT_LABEL, type Plan, type SceneItem } from '@wright/engine'
import { designable } from '@wright/engine/agent'
import { ArrowUp, ChevronDown, ChevronLeft, Loader2, Undo2, X } from 'lucide-react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useCallback, useMemo, useState } from 'react'
import DesignerGateSheet from '@/components/configurator/DesignerGateSheet'
import LeadSheet from '@/components/configurator/LeadSheet'
import OptionSheet from '@/components/configurator/OptionSheet'
import PreviewBar from '@/components/configurator/PreviewBar'
import StageLoading from '@/components/configurator/StageLoading'
import { roomOrder, selectionFor } from '@/components/configurator/targets'
import { compiled, shownDesign, useDesign } from '@/lib/design-store'
import { STEP_LABEL } from '@/lib/room-designer'
import { shareRoom } from '@/lib/share-room'
import type { Capturer } from '@/viewer/Capture'
import type { Callout } from '@/viewer/lite/LiteStage'
import type { NodeTarget } from '@/viewer/to-pascal'

const Stage = dynamic(() => import('@/viewer/lite/LiteStage'), { ssr: false })

/** The pieces a room is about, in the order a designer would name them; at most three are labelled. */
const HEROES = ['sofa', 'bed', 'dining_table', 'coffee_table', 'lounge_chair', 'sideboard', 'media_unit', 'rug']
const STEPS = ['planning', 'searching', 'choosing', 'laying out'] as const
const NO_PINS: Callout[] = []

const dims = (r: Plan['rooms'][number]) => `${r.w.toFixed(1)} × ${r.h.toFixed(1)} m`

function callouts(items: SceneItem[]): Callout[] {
  const out: Callout[] = []
  for (const slot of HEROES) {
    const item = items.find((i) => i.slot === slot)
    if (!item) continue
    const size = slot === 'rug' ? `${item.dims.w.toFixed(1)} × ${item.dims.d.toFixed(1)} m` : `${Math.round(item.dims.w * 100)} cm`
    out.push({ id: item.id, text: `${SLOT_LABEL[item.slot] ?? slot} · ${size}`, at: [item.at[0], item.at[1], item.elevation + Math.min(item.dims.h, 1) + 0.05] })
    if (out.length === 3) break
  }
  return out
}

export default function RoomScreen() {
  const design = useDesign((s) => s.design)
  const preview = useDesign((s) => s.preview)
  const showBefore = useDesign((s) => s.showBefore)
  const view = useDesign((s) => s.view)
  const setView = useDesign((s) => s.setView)
  const selection = useDesign((s) => s.selection)
  const select = useDesign((s) => s.select)
  const undo = useDesign((s) => s.undo)
  const canUndo = useDesign((s) => s.past.length > 0)
  const error = useDesign((s) => s.error)
  const designing = useDesign((s) => s.designing)
  const designRoom = useDesign((s) => s.designRoom)
  const reviseRoom = useDesign((s) => s.reviseRoom)

  const [ready, setReady] = useState(false)
  const [shell, setShell] = useState(false)
  const onShell = useCallback((shown: boolean) => { if (shown) setShell(true) }, [])
  const [started, setStarted] = useState(false)
  const onStart = useCallback(() => setStarted(true), [])
  const [capturer, setCapturer] = useState<{ fn: Capturer } | null>(null)
  const onCapturer = useCallback((fn: Capturer | null) => setCapturer(fn ? { fn } : null), [])
  const [picking, setPicking] = useState(false)
  const [lead, setLead] = useState(false)
  const [asking, setAsking] = useState(false)
  const [sharing, setSharing] = useState<'idle' | 'busy' | 'shared' | 'copied' | 'failed'>('idle')
  const [said, setSaid] = useState('')
  const [reply, setReply] = useState<string | null>(null)

  const shown = shownDesign({ design, preview, showBefore })
  const c = useMemo(() => (shown ? compiled(shown) : null), [shown])
  const roomId = view.kind === 'room' ? view.roomId : null
  const scene = useMemo(() => (c && roomId ? focusScene(c.scene, roomId) : c?.scene), [c, roomId])
  const plan = shown ? getPlan(shown.plan) : null
  const rooms = useMemo(() => (shown && plan ? roomOrder(shown, plan) : []), [shown, plan])
  const room = plan?.rooms.find((r) => r.id === roomId) ?? null
  const pins = useMemo(() => (scene ? callouts(scene.items) : []), [scene])

  const onTap = useCallback((target: NodeTarget) => {
    if (!plan) return
    const s = selectionFor(target, plan, view)
    if (s) select(s)
  }, [plan, view, select])
  const onCallout = useCallback((id: string) => {
    const item = scene?.items.find((i) => i.id === id)
    if (item) onTap({ kind: 'item', itemId: item.id, roomId: item.roomId, slot: item.slot })
  }, [scene, onTap])

  if (!shown || !c || !plan || !scene) return null
  const arrangement = roomId ? shown.rooms[roomId]?.arrangement : undefined
  const busyHere = !!designing && designing.roomId === roomId
  const canDesign = !!room && designable(room.type) && !!shown.designer

  const share = async () => {
    if (!capturer || !roomId) return
    setSharing('busy')
    try {
      const r = await shareRoom(shown, roomId, capturer.fn)
      setSharing(r.how === 'copied' ? 'copied' : r.how === 'shared' ? 'shared' : 'idle')
    } catch { setSharing('failed') }
  }
  const change = async () => {
    const text = said.trim()
    if (!text || !roomId || designing) return
    setSaid('')
    try { setReply(await reviseRoom(roomId, text)) } catch (e) { setReply((e as Error).message) }
  }

  return (
    <main className="fixed inset-0 flex flex-col bg-ground text-ink">
      <div className="relative min-h-0 flex-1">
        <Stage model={scene} view={view} onTap={onTap} onReady={setReady} onShell={onShell} onStart={onStart} onCapturer={onCapturer} callouts={arrangement && !selection && !lead ? pins : NO_PINS} onCallout={onCallout} />
        <span data-testid="status" className="sr-only">{ready ? 'ready' : 'loading'}</span>
        <StageLoading plan={plan} label={started ? 'Building your room…' : 'Opening your room…'} hidden={shell} />

        <header className="absolute inset-x-4 top-[max(16px,env(safe-area-inset-top))] z-10 flex items-center justify-between gap-2">
          <Link prefetch={false} href="/" aria-label="Home" className="grid h-9 w-9 place-items-center rounded-lg bg-ground/85 backdrop-blur"><ChevronLeft className="h-[18px] w-[18px]" /></Link>
          <button data-testid="room-picker" onClick={() => setPicking(true)} className="plan-label flex h-9 min-w-0 items-center gap-2 rounded-lg bg-ground/85 px-3 backdrop-blur">
            <span className="truncate">{room ? `${room.name} · ${dims(room)}` : 'Rooms'}</span><ChevronDown className="h-3.5 w-3.5 flex-none" />
          </button>
          {canUndo
            ? <button onClick={undo} aria-label="Undo" className="grid h-9 w-9 place-items-center rounded-lg bg-ground/85 backdrop-blur"><Undo2 className="h-4 w-4" /></button>
            : <span className="w-9" />}
        </header>
        {error && <p role="alert" onClick={() => useDesign.getState().clearError()} className="absolute inset-x-4 top-16 z-10 rounded-lg bg-ground px-3.5 py-2.5 text-[13px]">{error}</p>}
      </div>

      <section className="flex flex-col gap-3 px-5 pb-[max(22px,env(safe-area-inset-bottom))] pt-4">
        {busyHere ? (
          <div data-testid="room-designing" className="flex flex-col gap-2.5">
            <p className="plan-label text-brass">Your designer · step {Math.max(1, STEPS.indexOf(designing.step as (typeof STEPS)[number]) + 1)} of {STEPS.length}</p>
            <p className="flex items-center gap-2 text-[16px]"><Loader2 className="h-4 w-4 animate-spin" />{STEP_LABEL[designing.step]}</p>
            <div className="flex gap-1">
              {STEPS.map((st, i) => <span key={st} className={`h-[3px] flex-1 rounded-full ${i <= STEPS.indexOf(designing.step as (typeof STEPS)[number]) ? 'bg-brass' : 'bg-ink/15'}`} />)}
            </div>
            <p className="text-[13px] text-ink-soft">{designing.step === 'revising' ? 'A change takes under a minute.' : 'A room takes a minute or two. Look around meanwhile.'}</p>
          </div>
        ) : arrangement ? (
          <div data-testid="room-designed" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <p className="plan-label text-brass">Your designer</p>
              {asking ? (
                <span data-testid="redesign-confirm" className="plan-label flex items-center gap-3">
                  <button onClick={() => setAsking(false)} className="text-ink-soft">Keep</button>
                  <button data-testid="redesign-yes" onClick={() => { setAsking(false); if (roomId) void designRoom(roomId) }} className="text-ink">Start again</button>
                </span>
              ) : (
                <button data-testid="redesign-room" disabled={!!designing} onClick={() => setAsking(true)} className="plan-label text-ink-soft">Redesign</button>
              )}
            </div>
            <p data-testid="room-concept" className="line-clamp-3 text-[16px] leading-[1.45]">{reply ?? arrangement.note ?? 'Designed for you.'}{pins.length > 0 && !reply ? ' Tap a piece to swap it.' : ''}</p>
            <form onSubmit={(e) => { e.preventDefault(); void change() }} className="flex items-center gap-2 border-b border-ink/25 pb-1.5">
              <label className="sr-only" htmlFor="change">Say what to change</label>
              <input id="change" data-testid="change-input" value={said} onChange={(e) => setSaid(e.target.value)} placeholder="Say what to change…" maxLength={300} disabled={!!designing}
                className="min-w-0 flex-1 bg-transparent py-1.5 text-[15px] outline-none placeholder:text-mute" />
              <button type="submit" aria-label="Send" disabled={!said.trim() || !!designing} className="grid h-8 w-8 place-items-center rounded-md bg-ink text-ground disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
            </form>
            <div className="grid grid-cols-2 gap-2.5">
              <button data-testid="share-room" disabled={!capturer || sharing === 'busy' || !!designing} onClick={() => void share()} className="flex h-[50px] items-center justify-center gap-2 rounded-[10px] border border-ink/30 text-[15px] font-medium disabled:opacity-40">
                {sharing === 'busy' && <Loader2 className="h-4 w-4 animate-spin" />}{sharing === 'copied' ? 'Link copied' : sharing === 'shared' ? 'Share again' : sharing === 'failed' ? 'Try again' : 'Share'}
              </button>
              <button data-testid="make-real" onClick={() => setLead(true)} className="flex h-[50px] items-center justify-center gap-2 rounded-[10px] bg-ink text-[15px] font-medium text-ground">
                <span className="h-1.5 w-1.5 rounded-full bg-brass-light" />Make it real
              </button>
            </div>
            {sharing === 'copied' && <p className="text-[12.5px] text-ink-soft">Paste the link anywhere: WhatsApp, Instagram, TikTok.</p>}
          </div>
        ) : canDesign ? (
          <div data-testid="room-empty" className="flex flex-col gap-3">
            <p className="plan-label text-brass">{room!.name} · as you bought it</p>
            <p className="text-[16px] leading-[1.45]">Empty. Your designer furnishes it with pieces you can buy.</p>
            <button data-testid="design-room" disabled={!!designing} onClick={() => roomId && void designRoom(roomId)} className="flex h-[52px] items-center justify-center gap-2 rounded-[10px] bg-ink text-[15.5px] font-medium text-ground disabled:opacity-40">
              <span className="h-1.5 w-1.5 rounded-full bg-brass-light" />{designing ? 'Your designer is on another room…' : 'Design this room'}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="plan-label text-brass">{room?.name ?? 'Your apartment'}</p>
            <p className="text-[15px] leading-[1.45] text-ink-soft">Kitchens and bathrooms come finished as built. Tap a surface to change its finish.</p>
          </div>
        )}
      </section>

      {picking && (
        <div className="fixed inset-0 z-40 flex items-end bg-ink/30" onClick={() => setPicking(false)}>
          <nav aria-label="Rooms" className="sheet-in w-full rounded-t-2xl bg-ground px-5 pb-[max(22px,env(safe-area-inset-bottom))] pt-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-2">
              <p className="plan-label text-ink-soft">Rooms</p>
              <button aria-label="Close" onClick={() => setPicking(false)} className="grid h-9 w-9 place-items-center"><X className="h-4 w-4" /></button>
            </div>
            <ul>
              {rooms.map((r) => {
                const done = !!shown.rooms[r.id]?.arrangement
                return (
                  <li key={r.id}>
                    <button data-testid={`room-chip-${r.id}`} onClick={() => { setView({ kind: 'room', roomId: r.id }); setPicking(false) }}
                      className={`flex w-full items-center justify-between border-b border-ink/10 py-3.5 text-left ${r.id === roomId ? 'font-medium' : ''}`}>
                      <span className="text-[16px]">{r.name}</span>
                      <span className="plan-label flex items-center gap-2 text-ink-soft">{done && <span className="h-1.5 w-1.5 rounded-full bg-brass" />}{dims(r)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>
        </div>
      )}
      {lead && <LeadSheet design={shown} onClose={() => setLead(false)} />}
      <PreviewBar />
      <DesignerGateSheet />
      {selection && <OptionSheet design={shown} selection={selection} onClose={() => select(null)} />}
    </main>
  )
}
