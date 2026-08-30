'use client'

import { useRef, useState } from 'react'
import { ExternalLink, FileUp, ImagePlus, Pin, Printer, Sparkles } from 'lucide-react'
import { useExperiment, type ReferenceCard } from './experiment-context'
import { billFor, polygonArea } from '@/lib/wright-scene'

const id = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`

function PanelShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { setStage } = useExperiment()
  return <section className="absolute inset-0 overflow-y-auto bg-[#f5f2ec] text-[#1d1c19]"><header className="sticky top-0 z-10 flex items-center justify-between border-b border-black/10 bg-[#f5f2ec]/95 px-8 py-5 backdrop-blur"><div><h1 className="text-xl font-semibold tracking-tight">{title}</h1><p className="mt-1 text-xs text-black/50">{subtitle}</p></div><button onClick={() => setStage('viewport')} className="rounded-full border border-black/15 px-4 py-2 text-xs hover:bg-black/5">Return to viewport</button></header><div className="mx-auto max-w-6xl p-8">{children}</div></section>
}

export function ReferencesStage() {
  const { references, setReferences } = useExperiment()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const addCard = (card: Omit<ReferenceCard, 'id' | 'pinned'>) => setReferences((current) => [{ id: id(), pinned: false, ...card }, ...current])
  const importUrl = async () => {
    if (!url.trim() || busy) return
    setBusy(true)
    try {
      const response = await fetch('/api/refs/fetch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: url.trim() }) })
      if (!response.ok) throw new Error('Could not import that image URL')
      const data = await response.json() as { url: string }
      addCard({ url: data.url, label: new URL(url).hostname }); setUrl('')
    } finally { setBusy(false) }
  }
  const importFile = async (file: File) => {
    const form = new FormData(); form.append('file', file)
    const response = await fetch('/api/refs/upload', { method: 'POST', body: form })
    if (!response.ok) return
    const data = await response.json() as { url: string }
    addCard({ url: data.url, label: file.name })
  }
  return <PanelShell title="References" subtitle="Visual context stays host-owned and rides into Wright’s resolver."><div className="flex gap-2"><input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Paste an image or page URL" className="h-11 flex-1 rounded-xl border border-black/15 bg-white px-4 text-sm outline-none focus:border-black/40" /><button onClick={() => void importUrl()} disabled={busy} className="rounded-xl bg-black px-4 text-xs font-medium text-white">Import URL</button><button onClick={() => fileRef.current?.click()} className="flex items-center gap-2 rounded-xl border border-black/15 bg-white px-4 text-xs"><FileUp className="h-4 w-4" /> Upload</button><input ref={fileRef} hidden type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importFile(file) }} /></div><div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">{references.map((card) => <article key={card.id} className="overflow-hidden rounded-2xl border border-black/10 bg-white"><img src={card.url} alt={card.label} className="aspect-[4/3] w-full object-cover" /><div className="flex items-center justify-between gap-2 p-3"><p className="truncate text-xs">{card.label}</p><button onClick={() => setReferences((current) => current.map((item) => item.id === card.id ? { ...item, pinned: !item.pinned } : item))} title="Pin for AI" className={`rounded-full p-2 ${card.pinned ? 'bg-amber-200 text-amber-900' : 'bg-black/5 text-black/50'}`}><Pin className="h-3.5 w-3.5" /></button></div></article>)}</div></PanelShell>
}

export function BillStage() {
  const { scene, budget } = useExperiment()
  const bill = billFor(scene)
  return <PanelShell title="Bill of materials" subtitle="Projected from Pascal’s live graph; product metadata survives every manual edit."><div className="grid gap-4 md:grid-cols-3"><Metric label="Priced total" value={`EGP ${bill.total.toLocaleString()}`} /><Metric label="Unpriced lines" value={String(bill.unpriced)} /><Metric label="Budget" value={budget ? `EGP ${budget.toLocaleString()}` : 'Not set'} /></div><div className="mt-8 overflow-hidden rounded-2xl border border-black/10 bg-white"><table className="w-full text-left text-sm"><thead className="bg-black/[0.03] text-[11px] uppercase tracking-wider text-black/45"><tr><th className="px-4 py-3">Specification</th><th>Quantity</th><th>Unit price</th><th className="px-4 text-right">Subtotal</th></tr></thead><tbody>{bill.lines.map((line, index) => <tr key={`${line.label}-${index}`} className="border-t border-black/7"><td className="px-4 py-3">{line.url ? <a href={line.url} target="_blank" className="inline-flex items-center gap-1 hover:underline">{line.label}<ExternalLink className="h-3 w-3" /></a> : line.label}</td><td>{line.quantity} {line.unit}</td><td>{line.price == null ? 'Price on site' : `EGP ${line.price.toLocaleString()}`}</td><td className="px-4 text-right tabular-nums">{line.subtotal == null ? '—' : `EGP ${Math.round(line.subtotal).toLocaleString()}`}</td></tr>)}</tbody></table></div></PanelShell>
}

export function DrawingsStage() {
  const { scene } = useExperiment()
  return <PanelShell title="Drawings & schedules" subtitle="A live contract view of the Pascal building model."><div className="flex justify-end"><button onClick={() => window.print()} className="flex items-center gap-2 rounded-xl bg-black px-4 py-2 text-xs text-white"><Printer className="h-4 w-4" /> Print / PDF</button></div><div className="drawing-sheet mt-5 rounded-sm border border-black/15 bg-white p-8 shadow-sm"><div className="flex items-end justify-between border-b-2 border-black pb-4"><div><p className="text-2xl font-semibold">{scene.name}</p><p className="text-xs text-black/50">General arrangement · not for construction without professional review</p></div><p className="font-mono text-xs">A-101</p></div><div className="mt-8 grid gap-8 md:grid-cols-2"><Schedule title="Room schedule" rows={scene.zones.map((zone) => [zone.name, zone.category, `${polygonArea(zone.polygon).toFixed(1)} m²`, zone.floorMaterial.name])} /><Schedule title="Opening schedule" rows={scene.openings.map((opening) => [opening.id, opening.type, `${opening.width.toFixed(2)} × ${opening.height.toFixed(2)} m`, opening.wallId])} /><Schedule title="Wall schedule" rows={scene.walls.map((wall) => [wall.semantic ?? wall.id, wall.exterior ? 'exterior' : 'partition', `${Math.hypot(wall.end[0]-wall.start[0], wall.end[1]-wall.start[1]).toFixed(2)} m`, wall.material.name])} /><Schedule title="Construction intent" rows={(scene.annotations ?? []).map((annotation) => [annotation.kind.replaceAll('_', ' '), annotation.wallId ?? 'room point', `${annotation.height ?? 0} m AFFL`, annotation.note ?? (annotation.kind === 'remove_wall' ? 'Structural verification required' : '')])} /></div></div></PanelShell>
}

export function RendersStage() {
  const { renders, requestCapture } = useExperiment()
  return <PanelShell title="Renders" subtitle="Viewport captures come from Pascal’s actual camera; AI render remains an explicit paid action."><div className="flex gap-2"><button onClick={() => requestCapture(false)} className="flex items-center gap-2 rounded-xl border border-black/15 bg-white px-4 py-2 text-xs"><ImagePlus className="h-4 w-4" /> Capture viewport</button><button onClick={() => requestCapture(true)} className="flex items-center gap-2 rounded-xl bg-black px-4 py-2 text-xs text-white"><Sparkles className="h-4 w-4" /> Render with AI</button></div><p className="mt-3 text-[11px] text-black/45">“Render with AI” submits one paid backend render job. Nothing is submitted merely by opening this tab.</p><div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-3">{renders.map((render) => <figure key={render.id} className="overflow-hidden rounded-2xl border border-black/10 bg-white"><img src={render.url} alt="Wright render" className="aspect-video w-full object-cover" /><figcaption className="p-3 text-xs text-black/55">{render.mode === 'ai' ? 'AI render' : 'Pascal viewport'} · {new Date(render.createdAt).toLocaleTimeString()}</figcaption></figure>)}</div></PanelShell>
}

export function BuildStage() {
  const { scene } = useExperiment()
  const bill = billFor(scene)
  const warnings = [scene.items.length === 0 ? 'No furniture has been specified.' : null, bill.unpriced ? `${bill.unpriced} bill lines still need a price.` : null, scene.annotations?.some((annotation) => annotation.kind === 'remove_wall') ? 'Wall removal requires structural verification.' : null].filter(Boolean)
  return <PanelShell title="Build readiness" subtitle="The terminal handoff uses the same graph, quantities and construction intent."><div className="grid gap-4 md:grid-cols-3"><Metric label="Rooms" value={String(scene.zones.length)} /><Metric label="Products" value={String(scene.items.length)} /><Metric label="Construction points" value={String(scene.annotations?.length ?? 0)} /></div><div className="mt-8 rounded-2xl border border-black/10 bg-white p-6"><h2 className="font-semibold">Readiness gate</h2>{warnings.length ? <ul className="mt-3 space-y-2 text-sm text-amber-800">{warnings.map((warning) => <li key={warning}>• {warning}</li>)}</ul> : <p className="mt-3 text-sm text-emerald-700">All experiment checks are populated. Professional review is still required before construction.</p>}</div></PanelShell>
}

function Metric({ label, value }: { label: string; value: string }) { return <div className="rounded-2xl border border-black/10 bg-white p-5"><p className="text-xs text-black/45">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p></div> }
function Schedule({ title, rows }: { title: string; rows: string[][] }) { return <section><h2 className="border-b border-black pb-2 text-sm font-semibold">{title}</h2><table className="mt-2 w-full text-left text-[11px]"><tbody>{rows.map((row, index) => <tr key={`${title}-${index}`} className="border-b border-black/8">{row.map((cell, cellIndex) => <td key={cellIndex} className="py-2 pr-2">{cell}</td>)}</tr>)}</tbody></table></section> }
