'use client'

import { GRADE_LABEL, look as getLook, plan as getPlan, styleSummary } from '@wright/engine'
import { Camera, ChevronLeft, FileText, Images, Loader2, ShoppingBag, Undo2 } from 'lucide-react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Chip, Swatches } from '@/components/ui'
import { compiled, egp, shownDesign, useDesign } from '@/lib/design-store'
import { itemNodeId } from '@/viewer/ids'
import type { NodeTarget } from '@/viewer/to-pascal'
import Composer from './Composer'
import LookSheet from './LookSheet'
import OptionSheet from './OptionSheet'
import DesignerGateSheet from './DesignerGateSheet'
import PreviewBar from './PreviewBar'
import RendersSheet from './RendersSheet'
import RoomDesigner from './RoomDesigner'
import RoomLayouts from './RoomLayouts'
import SaveButton from './SaveButton'
import StageLoading from './StageLoading'
import TasteSheet from './TasteSheet'
import { useRenders } from '@/lib/renders'
import { saveCover, wantsCover } from '@/lib/cover'
import { quality } from '@/viewer/quality'
import type { Capturer } from '@/viewer/Capture'
import { roomOrder, selectionFor } from './targets'

const Stage = dynamic(() => import('@/viewer/Stage'), { ssr: false })

export default function Configurator() {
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
  const [ready, setReady] = useState(false)
  // There is an apartment on screen (its real models may still be arriving); it never goes back to blank.
  const [shell, setShell] = useState(false)
  const onShell = useCallback((shown: boolean) => { if (shown) setShell(true) }, [])
  // The wait, in the order it happens: the studio's scripts, the walls and floors, then the furniture.
  const [started, setStarted] = useState(false)
  const onStart = useCallback(() => setStarted(true), [])
  const [arriving, setArriving] = useState({ done: 0, total: 0 })
  const onArriving = useCallback((done: number, total: number) => setArriving((a) => (a.done === done && a.total === total ? a : { done, total })), [])
  const [lookOpen, setLookOpen] = useState(false)
  const [rendersOpen, setRendersOpen] = useState(false)
  const [capturer, setCapturer] = useState<{ fn: Capturer } | null>(null)
  const onCapturer = useCallback((fn: Capturer | null) => setCapturer(fn ? { fn } : null), [])
  const renders = useRenders((s) => s.items)
  const pending = useRenders((s) => s.pending)
  const renderError = useRenders((s) => s.error)
  useEffect(() => { useRenders.getState().hydrate() }, [])

  const shown = shownDesign({ design, preview, showBefore })
  const c = useMemo(() => (shown ? compiled(shown) : null), [shown])
  const plan = shown ? getPlan(shown.plan) : null
  const look = shown ? getLook(shown.look) : null
  const rooms = useMemo(() => (shown && plan ? roomOrder(shown, plan) : []), [shown, plan])
  // A taste design is named and coloured by its own style, not by the nearest look.
  const style = useMemo(() => (shown?.taste ? styleSummary(shown) : null), [shown])

  const selectedNodeIds = useMemo(() => {
    if (!selection || selection.kind !== 'slot' || !c) return []
    return c.scene.items.filter((i) => i.roomId === selection.roomId && i.slot === selection.slot).map((i) => itemNodeId(c.scene.planId, i))
  }, [selection, c])

  const onTap = useCallback((target: NodeTarget) => {
    if (!plan) return
    const s = selectionFor(target, plan, view)
    if (!s) return
    if (view.kind === 'overview') setView({ kind: 'room', roomId: s.roomId })
    select(s)
  }, [plan, view, setView, select])

  // The Design Book's cover: a still of this design, captured once the view has settled.
  useEffect(() => {
    if (!ready || !capturer || !design || preview || showBefore) return
    const room = view.kind === 'room'
    if (!wantsCover(design, room)) return
    // Software rendering captures on the CPU and would freeze the page: no cover there.
    const t = setTimeout(() => { void quality().then((q) => (q === 'low' ? null : capturer.fn().then((blob) => saveCover(design, room, blob)))).catch(() => {}) }, 2500)
    return () => clearTimeout(t)
  }, [ready, capturer, design, preview, showBefore, view])

  if (!shown || !c || !plan || !look) return null
  const designRenders = renders.filter((r) => r.planId === shown.plan && r.lookId === shown.look)
  const mixed = Object.values(shown.rooms).some((r) => r.grade)
  const styleName = style?.name ?? look.name
  const styleColors = style ? style.palette.map((p) => p.hex) : look.palette.slice(0, 5).map((p) => p.hex)

  return (
    <main className="fixed inset-0 overflow-hidden bg-ground">
      <div className="absolute inset-0 md:right-[420px]">
        <Stage model={c.scene} view={view} onTap={onTap} onReady={setReady} onShell={onShell} onStart={onStart} onArriving={onArriving} progressive selectedNodeIds={selectedNodeIds} onCapturer={onCapturer} />
        <span data-testid="status" className="sr-only">{ready ? 'ready' : 'loading'}</span>
        <StageLoading plan={plan} label={started ? 'Building your apartment…' : 'Opening the studio…'} hidden={shell} />
      </div>

      {/* Top bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-3 pt-[max(10px,env(safe-area-inset-top))] md:right-[420px]">
        <Link prefetch={false} href="/" aria-label="Home" className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full bg-panel/90 shadow-sm backdrop-blur">
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div className="pointer-events-auto min-w-0 rounded-full bg-panel/90 px-3.5 py-1.5 shadow-sm backdrop-blur">
          <p className="truncate text-[13px] font-medium leading-4">{plan.name}</p>
          <p className="truncate text-[11.5px] leading-4 text-mute">{styleName} · {mixed ? 'Mixed grades' : GRADE_LABEL[shown.grade]}</p>
        </div>
        <div className="flex-1" />
        <SaveButton />
        {canUndo && (
          <button onClick={undo} aria-label="Undo" className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full bg-panel/90 shadow-sm backdrop-blur">
            <Undo2 className="h-4 w-4" />
          </button>
        )}
        <Link prefetch={false} href="/buy" aria-label="Buy this home" className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full bg-panel/90 shadow-sm backdrop-blur md:hidden">
          <ShoppingBag className="h-4 w-4" />
        </Link>
        <Link prefetch={false} href="/book" data-testid="total" data-value={Math.round(c.bom.total)} className="pointer-events-auto flex h-10 flex-none items-center gap-2 rounded-full bg-ink px-3.5 text-panel shadow-sm md:hidden">
          <span className="tabular whitespace-nowrap text-[13px] font-medium">{egp(c.bom.total)}</span>
          <FileText className="h-4 w-4 opacity-70" />
        </Link>
      </header>

      {view.kind === 'room' && (
        <div className="pointer-events-none absolute inset-x-3 top-16 z-20 md:right-[432px]">
          <RoomDesigner design={shown} roomId={view.roomId} />
          <RoomLayouts design={shown} roomId={view.roomId} />
        </div>
      )}

      {error && (
        <p role="alert" className="absolute inset-x-3 top-16 z-30 mx-auto max-w-md rounded-2xl bg-panel px-4 py-3 text-[12.5px] shadow-md" onClick={() => useDesign.getState().clearError()}>{error}</p>
      )}

      {/* Capture + renders (Room view) */}
      <div className="absolute right-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-2 md:right-[432px]">
        {view.kind === 'room' && capturer && (
          <button
            data-testid="capture"
            aria-label="Render this view"
            disabled={!!pending[view.roomId]}
            onClick={() => void useRenders.getState().render(shown, view.roomId, capturer.fn)}
            className="grid h-12 w-12 place-items-center rounded-full bg-panel shadow-[0_2px_16px_rgba(28,27,25,0.12)]"
          >
            {pending[view.roomId] ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
          </button>
        )}
        {designRenders.length > 0 && (
          <button data-testid="renders-open" aria-label="Renders" onClick={() => setRendersOpen(true)} className="relative h-12 w-12 overflow-hidden rounded-full bg-panel shadow-[0_2px_16px_rgba(28,27,25,0.12)]">
            <img src={designRenders[0]!.url} alt="" className="h-full w-full object-cover" />
            <span className="absolute inset-0 grid place-items-center bg-ink/25 text-panel"><Images className="h-4 w-4" /></span>
          </button>
        )}
      </div>
      {renderError && <p role="alert" className="absolute inset-x-3 top-16 z-30 mx-auto max-w-md rounded-2xl bg-panel px-4 py-3 text-[12.5px] shadow-md">{renderError}</p>}

      {/* Bottom controls */}
      <footer className="absolute inset-x-0 bottom-0 z-20 pb-[max(12px,env(safe-area-inset-bottom))] md:right-[420px]">
        {shell && !ready && (
          <div className="pointer-events-none flex justify-center pb-2">
            <p data-testid="stage-arriving" className="tabular flex items-center gap-2 rounded-full bg-panel/95 px-3 py-1.5 text-[12px] text-ink-soft shadow-sm backdrop-blur">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />Bringing in the furniture{arriving.total > 0 ? ` · ${Math.min(arriving.done, arriving.total)} of ${arriving.total}` : '…'}
            </p>
          </div>
        )}
        <nav aria-label="Rooms" className="no-scrollbar flex gap-2 overflow-x-auto px-3 pb-2.5">
          <Chip testId="room-chip-overview" active={view.kind === 'overview'} onClick={() => setView({ kind: 'overview' })}>Whole home</Chip>
          {rooms.map((r) => (
            <Chip key={r.id} testId={`room-chip-${r.id}`} active={view.kind === 'room' && view.roomId === r.id} onClick={() => setView({ kind: 'room', roomId: r.id })}>{r.name}</Chip>
          ))}
        </nav>
        <div className="space-y-2 px-3">
          <div className="md:hidden"><Composer variant="bar" focus={view.kind === 'room' ? view.roomId : undefined} /></div>
          <button
            data-testid="look-bar"
            onClick={() => setLookOpen(true)}
            className="flex h-12 w-full items-center gap-3 rounded-2xl bg-panel px-3.5 text-left shadow-[0_2px_16px_rgba(28,27,25,0.08)]"
          >
            <Swatches colors={styleColors} className="h-6 w-6 flex-none" />
            <span data-testid="style-bar-name" className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{styleName}<span className="font-normal text-mute"> · {mixed ? 'Mixed' : GRADE_LABEL[shown.grade]}</span></span>
            <span className="text-[12.5px] text-mute">{shown.designer ? 'Your taste' : 'Change'}</span>
          </button>
        </div>
      </footer>

      {/* Desktop: the running bill lives in a right column. */}
      <aside className="absolute inset-y-0 right-0 hidden w-[420px] flex-col border-l border-hairline bg-panel md:flex">
        <div className="border-b border-hairline px-6 py-5">
          <p className="text-[12px] text-mute">Estimated total</p>
          <p data-testid="total-desktop" data-value={Math.round(c.bom.total)} className="tabular mt-0.5 text-[26px] font-semibold tracking-[-0.02em]">{egp(c.bom.total)}</p>
          <p className="tabular mt-1 text-[12px] text-mute">{Math.round(c.bom.area)} m² · EGP {c.bom.perM2.toLocaleString('en-US')}/m² {/* A home still waiting for its designer has little to be real yet: the share is said once a room is done. */}{shown.designer && !Object.values(shown.rooms).some((r) => r.arrangement) ? ' · furniture to come, room by room' : ` · ${Math.round((1 - c.bom.estimateShare) * 100)}% priced from real products`}</p>
        </div>
        <div className="max-h-[38%] overflow-y-auto border-b border-hairline px-6 py-4">
          <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-mute">By trade</p>
          <ul className="mt-2 space-y-1.5">
            {Object.entries(c.bom.byTrade).filter(([, v]) => v > 0).map(([t, v]) => (
              <li key={t} className="flex justify-between text-[13px]"><span className="text-ink-soft">{t}</span><span className="tabular">{egp(v)}</span></li>
            ))}
          </ul>
          <Link prefetch={false} href="/buy" data-testid="open-buy" className="mt-4 flex h-11 items-center justify-center gap-2 rounded-full bg-ink text-[13.5px] font-medium text-panel"><ShoppingBag className="h-4 w-4" />Buy this home</Link>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Link prefetch={false} href="/book" className="flex h-10 items-center justify-center rounded-full bg-panel text-[13px] font-medium text-ink shadow-[inset_0_0_0_1px_var(--color-line)]">Design Book</Link>
            <Link prefetch={false} href="/package" data-testid="open-package" className="flex h-10 items-center justify-center rounded-full bg-panel text-[13px] font-medium text-ink shadow-[inset_0_0_0_1px_var(--color-line)]">Contractor package</Link>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col px-6 py-4">
          <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-mute">{shown.designer ? 'Your designer' : 'Ask Wright'}</p>
          <p className="mt-1 text-[12px] leading-5 text-mute">{shown.designer ? 'Open a room for your designer to do. In a finished room, tap a piece to swap it for another you can buy.' : `Or tap anything in the apartment to see the alternatives ${shown.taste ? 'chosen for your taste' : `in ${look.name}`}.`}</p>
          <Composer variant="panel" focus={view.kind === 'room' ? view.roomId : undefined} />
        </div>
      </aside>

      <PreviewBar />
      <DesignerGateSheet />
      {selection && <OptionSheet design={shown} selection={selection} onClose={() => select(null)} />}
      {lookOpen && (shown.taste ? <TasteSheet design={shown} onClose={() => setLookOpen(false)} /> : <LookSheet design={shown} onClose={() => setLookOpen(false)} />)}
      {rendersOpen && <RendersSheet items={designRenders} planId={shown.plan} onClose={() => setRendersOpen(false)} />}
    </main>
  )
}
