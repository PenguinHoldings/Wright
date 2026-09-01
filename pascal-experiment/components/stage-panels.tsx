'use client'

import { useRef, useState } from 'react'
import { Download, ExternalLink, FileUp, Image as ImageIcon, ImagePlus, Pin, Printer } from 'lucide-react'
import { useExperiment, type ReferenceCard } from './experiment-context'
import { billFor, polygonArea, roomReadiness, sceneSummary } from '@/lib/wright-scene'
import { readEditorialBrief } from '@/lib/editorial-brief'
import { buildIssuePackage } from '@/lib/issue-package'

const id = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`

function downloadIssuePackage(scene: ReturnType<typeof useExperiment>['scene']) {
  const payload = buildIssuePackage(scene, readEditorialBrief())
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${scene.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'wright-project'}-issue-package.json`
  anchor.hidden = true
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function PanelShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { setStage } = useExperiment()
  return (
    <section className="absolute inset-0 overflow-y-auto bg-ground text-ink">
      <header className="sticky top-0 z-10 flex min-h-20 items-center justify-between gap-5 border-b border-hairline bg-ground/95 px-5 py-4 backdrop-blur-md sm:px-8">
        <div className="min-w-0">
          <h1 className="text-[18px] font-semibold tracking-[-0.02em]">{title}</h1>
          <p className="mt-1 max-w-2xl text-[12px] leading-5 text-mute">{subtitle}</p>
        </div>
        <button onClick={() => setStage('viewport')} className="flex-none rounded-lg border border-hairline bg-panel px-3 py-1.5 text-[11.5px] text-ink-soft transition-colors hover:border-line hover:text-ink">Viewport</button>
      </header>
      <div className="mx-auto max-w-6xl p-5 sm:p-8">{children}</div>
    </section>
  )
}

export function ReferencesStage() {
  const { references, setReferences } = useExperiment()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const addCard = (card: Omit<ReferenceCard, 'id' | 'pinned'>) => setReferences((current) => [{ id: id(), pinned: false, ...card }, ...current])
  const importUrl = async () => {
    if (!url.trim() || busy) return
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/refs/fetch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: url.trim() }) })
      if (!response.ok) throw new Error('Could not import that image URL')
      const data = await response.json() as { url: string }
      addCard({ url: data.url, label: new URL(url).hostname }); setUrl('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not import that reference')
    } finally { setBusy(false) }
  }
  const importFile = async (file: File) => {
    const form = new FormData(); form.append('file', file)
    const response = await fetch('/api/refs/upload', { method: 'POST', body: form })
    if (!response.ok) return
    const data = await response.json() as { url: string }
    addCard({ url: data.url, label: file.name })
  }
  return <PanelShell title="References" subtitle="Collect the visual decisions Wright should preserve while it edits the model."><div className="flex flex-col gap-2 sm:flex-row"><input value={url} onChange={(event) => setUrl(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void importUrl() }} placeholder="Paste an image or page URL" aria-label="Reference URL" className="h-10 min-w-0 flex-1 rounded-lg border border-hairline bg-panel px-3 text-[12.5px] outline-none focus:border-line" /><button onClick={() => void importUrl()} disabled={busy || !url.trim()} className="rounded-lg bg-ink px-4 text-[12px] font-medium text-white disabled:opacity-40">{busy ? 'Importing…' : 'Import URL'}</button><button onClick={() => fileRef.current?.click()} className="flex items-center justify-center gap-2 rounded-lg border border-hairline bg-panel px-4 py-2 text-[12px] text-ink-soft hover:border-line hover:text-ink"><FileUp className="h-3.5 w-3.5" /> Upload</button><input ref={fileRef} hidden type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importFile(file) }} /></div>{error && <p role="alert" className="mt-2 text-[11.5px] text-destructive">{error}</p>}<div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">{references.map((card) => <article key={card.id} className="overflow-hidden rounded-xl border border-hairline bg-panel"><img src={card.url} alt={card.label} loading="lazy" decoding="async" className="aspect-[4/3] w-full bg-inset object-cover" /><div className="flex items-center justify-between gap-2 p-3"><p className="truncate text-[12px]">{card.label}</p><button onClick={() => setReferences((current) => current.map((item) => item.id === card.id ? { ...item, pinned: !item.pinned } : item))} aria-pressed={card.pinned} title="Pin for AI" className={`rounded-md p-2 ${card.pinned ? 'bg-gold-wash text-brass-deep' : 'bg-inset text-mute hover:text-ink'}`}><Pin className="h-3.5 w-3.5" /></button></div></article>)}</div>{!references.length && <EmptyState title="No references yet" body="Add an image or URL, then pin the few references Wright should follow." />}</PanelShell>
}

export function BillStage() {
  const { scene, budget } = useExperiment()
  const bill = billFor(scene)
  return <PanelShell title="Bill of materials" subtitle="A live commercial view of the Pascal model, using Wright product metadata. Finish quantities include a 10% ordering allowance."><div className="grid gap-3 md:grid-cols-3"><Metric label="Priced total" value={`EGP ${bill.total.toLocaleString()}`} /><Metric label="Unpriced lines" value={String(bill.unpriced)} /><Metric label="Budget" value={budget ? `EGP ${budget.toLocaleString()}` : 'Not set'} /></div>{bill.lines.length ? <div className="mt-7 overflow-x-auto rounded-xl border border-hairline bg-panel"><table className="min-w-[680px] w-full text-left text-[12px]"><thead className="bg-inset/70 text-[10px] uppercase tracking-[0.08em] text-mute"><tr><th className="px-4 py-3">Specification</th><th>Quantity</th><th>Unit price</th><th className="px-4 text-right">Subtotal</th></tr></thead><tbody>{bill.lines.map((line, index) => <tr key={`${line.label}-${index}`} className="border-t border-hairline"><td className="px-4 py-3">{line.url ? <a href={line.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">{line.label}<ExternalLink className="h-3 w-3" /></a> : line.label}</td><td className="font-data text-[11px]">{line.quantity} {line.unit}</td><td className="font-data text-[11px]">{line.price == null ? 'Price on site' : `EGP ${line.price.toLocaleString()}`}</td><td className="px-4 text-right font-data text-[11px]">{line.subtotal == null ? '—' : `EGP ${Math.round(line.subtotal).toLocaleString()}`}</td></tr>)}</tbody></table></div> : <EmptyState title="The bill is empty" body="Place products or specify finishes to start building a live budget." />}</PanelShell>
}

export function DrawingsStage() {
  const { scene } = useExperiment()
  const summary = sceneSummary(scene)
  return <PanelShell title="Drawings & schedules" subtitle="A live contract view compiled from the same building model you edit."><div className="flex justify-end gap-2"><button onClick={() => downloadIssuePackage(scene)} className="flex items-center gap-2 rounded-lg border border-hairline bg-panel px-4 py-2 text-[12px] text-ink-soft hover:border-line hover:text-ink"><Download className="h-3.5 w-3.5" /> Export package</button><button onClick={() => window.print()} className="flex items-center gap-2 rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white hover:opacity-85"><Printer className="h-3.5 w-3.5" /> Print / PDF</button></div><div className="drawing-sheet mt-5 rounded-sm border border-line bg-panel p-5 shadow-hairline sm:p-8"><div className="flex items-end justify-between gap-4 border-b-2 border-ink pb-4"><div><p className="text-xl font-semibold tracking-tight">{scene.name}</p><p className="mt-1 text-[11px] text-mute">General arrangement · professional review required before construction</p></div><p className="font-data text-[11px]">A-101</p></div><div className="mt-7 grid gap-8 md:grid-cols-2"><Schedule title="Room schedule" rows={scene.zones.map((zone) => [zone.name, zone.category, `${polygonArea(zone.polygon).toFixed(1)} m²`, zone.floorMaterial.name])} /><Schedule title="Furniture schedule" rows={scene.items.map((item) => { const zoneId = summary.items.find((entry) => entry.id === item.id)?.zone; const zone = scene.zones.find((candidate) => candidate.id === zoneId); const price = item.product?.price_egp ? `EGP ${item.product.price_egp.toLocaleString()}` : 'Price on site'; return [item.product?.title ?? item.assetKey, zone?.name ?? 'Unassigned', `${item.position[0].toFixed(2)}, ${item.position[1].toFixed(2)} m`, `${price}${item.retained ? ' · KEEP' : ''}`] })} /><Schedule title="Opening schedule" rows={scene.openings.map((opening) => [opening.id, opening.type, `${opening.width.toFixed(2)} × ${opening.height.toFixed(2)} m`, opening.wallId])} /><Schedule title="Wall schedule" rows={scene.walls.map((wall) => [wall.semantic ?? wall.id, wall.exterior ? 'exterior' : 'partition', `${Math.hypot(wall.end[0]-wall.start[0], wall.end[1]-wall.start[1]).toFixed(2)} m`, wall.material.name])} /><Schedule title="Construction intent" rows={(scene.annotations ?? []).map((annotation) => [annotation.kind.replaceAll('_', ' '), annotation.wallId ?? 'room point', `${annotation.height ?? 0} m AFFL`, annotation.note ?? (annotation.kind === 'remove_wall' ? 'Structural verification required' : '')])} /></div></div></PanelShell>
}

export function RendersStage() {
  const { renders, requestCapture } = useExperiment()
  return <PanelShell title="Renders" subtitle="Capture Pascal’s real camera, or deliberately send that view through Wright’s paid render pipeline."><div className="flex flex-wrap gap-2"><button onClick={() => requestCapture(false)} className="flex items-center gap-2 rounded-lg border border-hairline bg-panel px-4 py-2 text-[12px] text-ink-soft hover:border-line hover:text-ink"><ImagePlus className="h-3.5 w-3.5" /> Capture viewport</button><button onClick={() => requestCapture(true)} className="flex items-center gap-2 rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white hover:opacity-85"><ImageIcon className="h-3.5 w-3.5" /> Create render</button></div><p className="mt-3 text-[11px] text-mute">AI rendering is paid and always asks for confirmation. Opening this view never submits a job.</p><div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{renders.map((render) => <figure key={render.id} className="overflow-hidden rounded-xl border border-hairline bg-panel"><img src={render.url} alt="Wright render" loading="lazy" decoding="async" className="aspect-video w-full bg-inset object-cover" /><figcaption className="p-3 text-[11px] text-mute"><span className="text-ink-soft">{render.mode === 'ai' ? 'AI render' : 'Pascal viewport'}</span> · <span className="font-data">{new Date(render.createdAt).toLocaleTimeString()}</span></figcaption></figure>)}</div>{!renders.length && <EmptyState title="No captures yet" body="Frame the room in the viewport, then capture exactly what you see." />}</PanelShell>
}

export function BuildStage() {
  const { scene } = useExperiment()
  const bill = billFor(scene)
  const readiness = roomReadiness(scene)
  const warnings = [scene.items.length === 0 ? 'No furniture has been specified.' : null, ...readiness.filter((room) => !room.complete).map((room) => `${room.name}: ${room.missing.length ? `missing ${room.missing.join(', ')}` : 'room programme not defined'}.`), bill.unpriced ? `${bill.unpriced} bill lines still need a price.` : null, scene.annotations?.some((annotation) => annotation.kind === 'remove_wall') ? 'Wall removal requires structural verification.' : null].filter(Boolean) as string[]
  return <PanelShell title="Build readiness" subtitle="The terminal handoff uses the same graph, quantities and construction intent."><div className="grid gap-3 md:grid-cols-3"><Metric label="Rooms complete" value={`${readiness.filter((room) => room.complete).length} / ${readiness.length}`} /><Metric label="Products" value={String(scene.items.length)} /><Metric label="Construction points" value={String(scene.annotations?.length ?? 0)} /></div><div className="mt-7 rounded-xl border border-hairline bg-panel p-5"><h2 className="text-[13px] font-semibold">Readiness gate</h2>{warnings.length ? <ul className="mt-3 space-y-2 text-[12px] leading-5 text-brass-deep">{warnings.map((warning) => <li key={warning} className="flex gap-2"><span aria-hidden="true">—</span><span>{warning}</span></li>)}</ul> : <p className="mt-3 text-[12px] leading-5 text-ink-soft">All experiment checks are populated. Professional review is still required before construction.</p>}</div></PanelShell>
}

function Metric({ label, value }: { label: string; value: string }) { return <div className="rounded-xl border border-hairline bg-panel p-4"><p className="text-[11px] text-mute">{label}</p><p className="mt-2 font-data text-[19px] font-medium tracking-tight text-ink">{value}</p></div> }
function EmptyState({ title, body }: { title: string; body: string }) { return <div className="mt-7 rounded-xl border border-dashed border-line bg-panel/50 px-5 py-10 text-center"><p className="text-[13px] font-medium text-ink">{title}</p><p className="mx-auto mt-1 max-w-sm text-[12px] leading-5 text-mute">{body}</p></div> }
function Schedule({ title, rows }: { title: string; rows: string[][] }) { return <section><h2 className="border-b border-ink pb-2 text-[12px] font-semibold">{title}</h2>{rows.length ? <div className="overflow-x-auto"><table className="mt-2 min-w-full text-left text-[10.5px]"><tbody>{rows.map((row, index) => <tr key={`${title}-${index}`} className="border-b border-hairline">{row.map((cell, cellIndex) => <td key={cellIndex} className={`py-2 pr-3 ${cellIndex > 1 ? 'font-data text-mute' : ''}`}>{cell}</td>)}</tr>)}</tbody></table></div> : <p className="py-5 text-[11px] text-mute">No entries yet.</p>}</section> }
