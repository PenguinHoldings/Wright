'use client'

import { useRef, useState } from 'react'
import { Download, ExternalLink, FileUp, Image as ImageIcon, ImagePlus, Pin, Printer } from 'lucide-react'
import { useExperiment, type ReferenceCard } from './experiment-context'
import { billFor, polygonArea, roomReadiness, sceneSummary } from '@/lib/wright-scene'
import { readEditorialBrief } from '@/lib/editorial-brief'
import { buildIssuePackage } from '@/lib/issue-package'
import { currentProject, saveProjectTransaction } from '@/lib/wright-api'
import { projectBindingsBill } from '@/lib/domain-bill'
import { buildBindingTransaction } from '@/lib/bind-design'
import { buildWorkPackageTransaction } from '@/lib/issue-packages'
import { buildAcceptBuildTransaction, buildAcceptHandoverTransaction } from '@/lib/accept-build'
import { deriveWorkPackages, type BuildBinding } from '@/lib/work-packages'
import { assembleHandover } from '@/lib/handover-record'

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
        <button onClick={() => setStage('viewport')} className="flex-none rounded-lg border border-hairline bg-panel px-3 py-1.5 text-[11.5px] text-ink-soft transition-colors hover:border-line hover:text-ink">Design</button>
      </header>
      <div className="mx-auto max-w-6xl p-5 sm:p-8">{children}</div>
    </section>
  )
}

export function ReferencesStage() {
  const { references, setReferences, openDirectionStudy } = useExperiment()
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
  return <PanelShell title="Direction" subtitle="Direction · Which whole-home direction should Wright preserve? Approve a direction, then keep the references it should follow."><DirectionSummary onRefine={openDirectionStudy} /><h2 className="mt-9 text-[13px] font-semibold text-ink">References</h2><p className="mb-3 mt-1 text-[12px] text-mute">Evidence Wright should preserve — cited, not decorative. Pin the few that matter.</p><div className="flex flex-col gap-2 sm:flex-row"><input value={url} onChange={(event) => setUrl(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void importUrl() }} placeholder="Paste an image or page URL" aria-label="Reference URL" className="h-10 min-w-0 flex-1 rounded-lg border border-hairline bg-panel px-3 text-[12.5px] outline-none focus:border-line" /><button onClick={() => void importUrl()} disabled={busy || !url.trim()} className="rounded-lg bg-ink px-4 text-[12px] font-medium text-white disabled:opacity-40">{busy ? 'Importing…' : 'Import URL'}</button><button onClick={() => fileRef.current?.click()} className="flex items-center justify-center gap-2 rounded-lg border border-hairline bg-panel px-4 py-2 text-[12px] text-ink-soft hover:border-line hover:text-ink"><FileUp className="h-3.5 w-3.5" /> Upload</button><input ref={fileRef} hidden type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importFile(file) }} /></div>{error && <p role="alert" className="mt-2 text-[11.5px] text-destructive">{error}</p>}<div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">{references.map((card) => <article key={card.id} className="overflow-hidden rounded-xl border border-hairline bg-panel"><img src={card.url} alt={card.label} loading="lazy" decoding="async" className="aspect-[4/3] w-full bg-inset object-cover" /><div className="flex items-center justify-between gap-2 p-3"><p className="truncate text-[12px]">{card.label}</p><button onClick={() => setReferences((current) => current.map((item) => item.id === card.id ? { ...item, pinned: !item.pinned } : item))} aria-pressed={card.pinned} title="Pin for AI" className={`rounded-md p-2 ${card.pinned ? 'bg-gold-wash text-brass-deep' : 'bg-inset text-mute hover:text-ink'}`}><Pin className="h-3.5 w-3.5" /></button></div></article>)}</div>{!references.length && <EmptyState title="No references yet" body="Add an image or URL, then pin the few references Wright should follow." />}</PanelShell>
}

function BillStateTag({ state }: { state: 'exact' | 'unresolved' }) {
  return state === 'exact'
    ? <span className="rounded-md bg-inset px-1.5 py-0.5 font-data text-[9.5px] text-ink-soft">Exact · current</span>
    : <span className="rounded-md bg-gold-wash px-1.5 py-0.5 font-data text-[9.5px] text-brass-deep">Unresolved</span>
}

function GovernedBill() {
  const [busy, setBusy] = useState(false)
  const [, setTick] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const doc = currentProject()
  const domain = doc ? projectBindingsBill(doc.bindings ?? []) : null
  if (!domain) return null
  const egp = (value: number) => `EGP ${Math.round(value).toLocaleString()}`
  const bind = async () => {
    const current = currentProject()
    if (!current || busy) return
    const { transaction, bindingCount } = buildBindingTransaction(current)
    if (!bindingCount) { setError('No placed products to bind yet — add products in Design first.'); return }
    setBusy(true); setError(null)
    try {
      await saveProjectTransaction(transaction)
      setTick((value) => value + 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Binding could not be saved.')
    } finally { setBusy(false) }
  }
  const bindButton = (label: string, primary: boolean) => (
    <button onClick={() => void bind()} disabled={busy} className={`flex-none rounded-lg px-4 py-2 text-[12px] font-medium disabled:opacity-50 ${primary ? 'bg-ink text-white hover:opacity-85' : 'border border-hairline bg-panel text-ink-soft hover:border-line hover:text-ink'}`}>{busy ? 'Binding…' : label}</button>
  )
  if (!domain.lines.length) {
    return <section className="mt-6 rounded-xl border border-dashed border-line bg-panel/50 px-5 py-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[13px] font-semibold text-ink">Bound specifications</h2>
          <p className="mt-1 text-[11px] text-mute">No product lines are bound to this revision.</p>
        </div>
        {bindButton('Bind placed products', true)}
      </div>
      {error && <p role="alert" className="mt-2 text-[11.5px] text-destructive">{error}</p>}
    </section>
  }
  return <section className="mt-6 rounded-xl border border-hairline bg-panel p-5">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 className="text-[13px] font-semibold text-ink">Bound specifications</h2>
        <p className="mt-1 text-[11px] text-mute">Canonical lines at the approved revision.</p>
      </div>
      {bindButton('Re-bind from design', true)}
    </div>
    <FactStrip items={[
      { label: 'Exact', value: egp(domain.committedTotalEgp) },
      { label: 'Quoted + allowance', value: egp(domain.estimatedTotalEgp) },
      { label: 'Open', value: String(domain.counts.stale + domain.counts.unresolved) },
    ]} />
    <details className="mt-4 border-t border-hairline pt-3">
      <summary className="cursor-pointer text-[11.5px] text-ink-soft">Details</summary>
      <div className="mt-3 space-y-1 text-[11px] text-mute">
        <p>Stale lines: {egp(domain.staleTotalEgp)} · delivery: {egp(domain.deliveryTotal)} · installation: {egp(domain.installationTotal)}.</p>
        <p>Binding is revisioned and reversible. The live scene is not the commercial record.</p>
      </div>
    </details>
    {error && <p role="alert" className="mt-2 text-[11.5px] text-destructive">{error}</p>}
  </section>
}

export function BillStage() {
  const { scene, budget } = useExperiment()
  const bill = billFor(scene)
  const exactTotal = bill.total
  const unresolved = bill.unpriced
  const overBudget = budget != null && exactTotal > budget
  const budgetValue = budget == null ? 'Not set' : overBudget
    ? `Over by EGP ${Math.round(exactTotal - budget).toLocaleString()}`
    : `EGP ${Math.round(budget - exactTotal).toLocaleString()} left`
  return <PanelShell title="Budget & orders" subtitle="Exact prices, open lines, and the next buying step.">
    <FactStrip items={[
      { label: 'Exact total', value: `EGP ${Math.round(exactTotal).toLocaleString()}` },
      { label: 'Needs price', value: String(unresolved) },
      { label: budget == null ? 'Budget' : overBudget ? 'Over budget' : 'Budget left', value: budgetValue },
    ]} />
    {budget != null && budget > 0 && <div className="mt-5 rounded-xl border border-hairline bg-panel p-4">
      <div className="flex items-center justify-between gap-4"><span className="text-[12px] font-semibold text-ink">Budget use</span><span className="font-data text-[11px] text-mute">EGP {Math.round(exactTotal).toLocaleString()} / {budget.toLocaleString()}</span></div>
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-inset"><div className={`h-full rounded-full ${overBudget ? 'bg-destructive' : 'bg-brass'}`} style={{ width: `${Math.min(100, (exactTotal / budget) * 100)}%` }} /></div>
      <p className="mt-2 text-[10.5px] text-mute">Exact prices only.</p>
    </div>}
    <GovernedBill />
    <details className="mt-5 rounded-xl border border-hairline bg-panel px-4 py-3">
      <summary className="cursor-pointer text-[11.5px] font-medium text-ink-soft">Pricing rules and allowances</summary>
      <div className="mt-3 space-y-2 text-[11px] leading-5 text-mute">
        <p>Exact, current prices enter the total. Unresolved lines stay outside it.</p>
        <dl className="divide-y divide-hairline">
          {[
            ['Products', `EGP ${Math.round(exactTotal).toLocaleString()}`],
            ['Unresolved lines', `${unresolved} awaiting a price or quote`],
            ['Delivery', 'Added when procurement is connected'],
            ['Installation', 'Added when packages are assigned'],
            ['Tax', 'Added at quote'],
            ['Contingency', 'Set with Wright against project risk'],
          ].map(([label, value]) => <div key={label} className="flex items-center justify-between gap-4 py-2"><dt className="text-ink-soft">{label}</dt><dd className="text-right font-data text-[10.5px] text-mute">{value}</dd></div>)}
        </dl>
      </div>
    </details>
    {bill.lines.length ? <div className="mt-5 overflow-x-auto rounded-xl border border-hairline bg-panel"><table className="min-w-[720px] w-full text-left text-[12px]"><thead className="bg-inset/70 text-[10px] uppercase tracking-[0.08em] text-mute"><tr><th className="px-4 py-3">Specification</th><th>State</th><th>Quantity</th><th>Unit price</th><th className="px-4 text-right">Subtotal</th></tr></thead><tbody>{bill.lines.map((line, index) => <tr key={`${line.label}-${index}`} className="border-t border-hairline"><td className="px-4 py-3">{line.url ? <a href={line.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">{line.label}<ExternalLink className="h-3 w-3" /></a> : line.label}</td><td><BillStateTag state={line.price == null ? 'unresolved' : 'exact'} /></td><td className="font-data text-[11px]">{line.quantity} {line.unit}</td><td className="font-data text-[11px]">{line.price == null ? 'Needs quote' : `EGP ${line.price.toLocaleString()}`}</td><td className="px-4 text-right font-data text-[11px]">{line.subtotal == null ? '—' : `EGP ${Math.round(line.subtotal).toLocaleString()}`}</td></tr>)}</tbody></table></div> : <EmptyState title="The bill is empty" body="Place products or specify finishes to start building a live budget." />}
  </PanelShell>
}

function DerivedWorkPackages({ scene }: { scene: ReturnType<typeof useExperiment>['scene'] }) {
  const { setStage } = useExperiment()
  const summary = sceneSummary(scene)
  const bindings: BuildBinding[] = [
    ...scene.zones.flatMap((zone) => zone.floorMaterial?.product ? [{ id: `finish_${zone.id}`, roomId: zone.id, kind: 'finish' as const }] : []),
    ...summary.items.filter((item) => item.zone).map((item) => ({ id: item.id, roomId: item.zone as string, kind: 'product' as const, nodeId: item.id })),
  ]
  const structural = (scene.annotations ?? []).filter((annotation) => annotation.kind === 'remove_wall').map((annotation) => ({ id: annotation.id, description: `remove wall ${annotation.wallId ?? ''}`.trim() }))
  const doc = currentProject()
  const graphRevision = doc?.graphRevision ?? 0
  const { packages, milestones } = deriveWorkPackages({ graphRevision, rooms: scene.zones.map((zone) => ({ id: zone.id, name: zone.name })), bindings, structural })
  if (!packages.length) return <div className="mt-6"><EmptyState title="No work packages yet" body="Bind placed products in Buy to create site work." /><button onClick={() => setStage('bill')} className="mx-auto mt-3 block rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white hover:opacity-85">Open Buy</button></div>
  const titleOf = (id: string) => packages.find((entry) => entry.id === id)?.title ?? id
  return <div className="mt-6"><DerivedWorkPackagesInner packages={packages} milestones={milestones} titleOf={titleOf} /></div>
}

function DerivedWorkPackagesInner({ packages, milestones, titleOf }: { packages: ReturnType<typeof deriveWorkPackages>['packages']; milestones: ReturnType<typeof deriveWorkPackages>['milestones']; titleOf: (id: string) => string }) {
  const [busy, setBusy] = useState(false)
  const [, setTick] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const doc = currentProject()
  const issued = doc?.workPackages ?? []
  const hasBindings = (doc?.bindings ?? []).length > 0
  const openIssues = (doc?.issues ?? []).filter((issue) => issue.status === 'open' || issue.status === 'in-review')
  const issue = async () => {
    const current = currentProject()
    if (!current || busy) return
    const { transaction, packageCount } = buildWorkPackageTransaction(current)
    if (!packageCount) { setError('No packages to issue — bind placed products in Buy first.'); return }
    setBusy(true); setError(null)
    try { await saveProjectTransaction(transaction); setTick((value) => value + 1) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Packages could not be issued.') }
    finally { setBusy(false) }
  }
  const acceptable = issued.filter((pkg) => pkg.status === 'issued' || pkg.status === 'in-progress' || pkg.status === 'blocked')
  const accept = async () => {
    const current = currentProject()
    if (!current || busy) return
    const { transaction, acceptedCount } = buildAcceptBuildTransaction(current)
    if (!acceptedCount) { setError('No issued packages to accept yet.'); return }
    setBusy(true); setError(null)
    try { await saveProjectTransaction(transaction); setTick((value) => value + 1) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Packages could not be accepted.') }
    finally { setBusy(false) }
  }
  const issuedById = new Map(issued.map((entry) => [entry.id, entry]))
  const statusLabel = (status: typeof packages[number]['status']) => status === 'draft' ? 'Draft' : status === 'in-progress' ? 'In progress' : status === 'accepted' ? 'Accepted' : status === 'complete' ? 'Complete' : status === 'blocked' ? 'Blocked' : 'Issued'
  const statusTone = (status: typeof packages[number]['status']) => status === 'blocked' ? 'text-destructive' : status === 'accepted' || status === 'complete' ? 'text-ink-soft' : status === 'draft' ? 'text-mute' : 'text-brass-deep'
  const nextAction = (status: typeof packages[number]['status']) => status === 'draft'
    ? hasBindings ? 'Issue package' : 'Bind products in Buy'
    : status === 'issued' ? 'Start site work'
      : status === 'in-progress' ? 'Add site proof'
        : status === 'blocked' ? 'Resolve blocker'
          : status === 'complete' ? 'Review completion' : 'Done'
  const owner = (entry: typeof packages[number]) => {
    const names = (issuedById.get(entry.id)?.assignedActorIds ?? []).map((actorId) => doc?.actors.find((actor) => actor.id === actorId)?.displayName).filter(Boolean)
    return names.length ? names.join(', ') : 'Unassigned'
  }
  const issuedCount = packages.filter((entry) => (issuedById.get(entry.id)?.status ?? entry.status) !== 'draft').length
  return <>
    <section aria-labelledby="work-packages-heading">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="work-packages-heading" className="text-[15px] font-semibold text-ink">Work packages</h2><p className="mt-1 text-[11px] text-mute">Site scope from this design.</p></div><span className={`rounded-md px-2 py-0.5 font-data text-[10px] ${issuedCount ? 'bg-gold-wash text-brass-deep' : 'bg-inset text-mute'}`}>{issuedCount} / {packages.length} issued</span></div>
    <FactStrip items={[{ label: 'Packages', value: String(packages.length) }, { label: 'Issued', value: String(issuedCount) }, { label: 'Open issues', value: String(openIssues.length) }]} />
    <div className="mt-4 divide-y divide-hairline border-y border-hairline">
      {packages.map((entry) => {
        const record = issuedById.get(entry.id)
        const state = record?.status ?? entry.status
        const ms = milestones.find((milestone) => milestone.workPackageId === entry.id)
        const packageIssues = openIssues.filter((issue) => issue.workPackageId === entry.id)
        return <article key={entry.id} className="py-4">
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="truncate text-[13px] font-medium text-ink">{entry.title}</h3><p className={`mt-1 text-[11px] ${statusTone(state)}`}>{statusLabel(state)} · {owner(entry)}</p></div><span className={`flex-none font-data text-[10px] ${packageIssues.length ? 'text-destructive' : 'text-mute'}`}>{packageIssues.length} open {packageIssues.length === 1 ? 'issue' : 'issues'}</span></div>
          <div className="mt-3 text-[11px]"><p className="text-mute">Next</p><p className="mt-1 text-ink-soft">{nextAction(state)}</p></div>
          <details className="mt-3"><summary className="cursor-pointer text-[11px] text-ink-soft">Details</summary><div className="mt-2 space-y-1 text-[11px] leading-5 text-mute"><p>Revision: rev {record?.graphRevision ?? entry.graphRevision} · scope: {entry.bindingIds.length} {entry.bindingIds.length === 1 ? 'item' : 'items'}.</p>{entry.dependencyPackageIds.length > 0 && <p>After: {entry.dependencyPackageIds.map(titleOf).join(' · ')}.</p>}{ms && <p>Milestone: {ms.title} · {ms.status}.</p>}<p>Acceptance: {entry.acceptanceCriteria.join(' · ')}.</p></div></details>
        </article>
      })}
    </div>
      <div className="mt-4 flex flex-wrap items-center gap-3"><button onClick={() => void issue()} disabled={busy || !hasBindings} className="flex-none rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white hover:opacity-85 disabled:opacity-50">{busy ? 'Working…' : issued.length ? 'Re-issue work packages' : 'Issue work packages'}</button>{acceptable.length > 0 && <button onClick={() => void accept()} disabled={busy} className="flex-none rounded-lg border border-hairline bg-panel px-4 py-2 text-[12px] font-medium text-ink-soft hover:border-line hover:text-ink disabled:opacity-50">Accept {acceptable.length} package{acceptable.length === 1 ? '' : 's'} with evidence</button>}{!hasBindings && <span className="text-[11px] text-mute">Bind products in Buy first.</span>}</div>
    </section>
    {error && <p role="alert" className="mt-2 text-[11.5px] text-destructive">{error}</p>}
  </>
}

export function DrawingsStage() {
  const { scene } = useExperiment()
  const summary = sceneSummary(scene)
  const [openSheet, setOpenSheet] = useState(false)
  const [selectedSheetId, setSelectedSheetId] = useState('A-101')
  const furnitureRows = scene.items.map((item) => {
    const zoneId = summary.items.find((entry) => entry.id === item.id)?.zone
    const zone = scene.zones.find((candidate) => candidate.id === zoneId)
    const price = item.product?.price_egp ? `EGP ${item.product.price_egp.toLocaleString()}` : 'Price on site'
    return [item.product?.title ?? item.assetKey, zone?.name ?? 'Unassigned', `${item.position[0].toFixed(2)}, ${item.position[1].toFixed(2)} m`, `${price}${item.retained ? ' · KEEP' : ''}`]
  })
  const sheets = [
    { id: 'A-101', title: 'General arrangement', summary: 'Rooms, openings and walls', count: scene.zones.length + scene.openings.length + scene.walls.length, sections: [
      { title: 'Room schedule', headers: ['Room', 'Type', 'Area', 'Finish'], rows: scene.zones.map((zone) => [zone.name, zone.category, `${polygonArea(zone.polygon).toFixed(1)} m²`, zone.floorMaterial.name]) },
      { title: 'Opening schedule', headers: ['Opening', 'Type', 'Size', 'Wall'], rows: scene.openings.map((opening) => [opening.id, opening.type, `${opening.width.toFixed(2)} × ${opening.height.toFixed(2)} m`, opening.wallId]) },
      { title: 'Wall schedule', headers: ['Wall', 'Class', 'Length', 'Material'], rows: scene.walls.map((wall) => [wall.semantic ?? wall.id, wall.exterior ? 'exterior' : 'partition', `${Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]).toFixed(2)} m`, wall.material.name]) },
    ] },
    { id: 'A-102', title: 'Furniture schedule', summary: 'Placed products and location', count: furnitureRows.length, sections: [{ title: 'Furniture schedule', headers: ['Product', 'Room', 'Position', 'Price'], rows: furnitureRows }] },
    { id: 'A-103', title: 'Finishes schedule', summary: 'Room finishes and products', count: scene.zones.length, sections: [{ title: 'Finish schedule', headers: ['Room', 'Type', 'Area', 'Finish'], rows: scene.zones.map((zone) => [zone.name, zone.category, `${polygonArea(zone.polygon).toFixed(1)} m²`, zone.floorMaterial.name]) }] },
    { id: 'A-104', title: 'Construction intent', summary: 'Notes requiring site review', count: (scene.annotations ?? []).length, sections: [{ title: 'Construction intent', headers: ['Note', 'Location', 'Height', 'Record'], rows: (scene.annotations ?? []).map((annotation) => [annotation.kind.replaceAll('_', ' '), annotation.wallId ?? 'room point', `${annotation.height ?? 0} m AFFL`, annotation.note ?? (annotation.kind === 'remove_wall' ? 'Structural verification required' : '')]) }] },
  ]
  const selectedSheet = sheets.find((sheet) => sheet.id === selectedSheetId) ?? sheets[0]!
  return <PanelShell title="Drawings" subtitle="Sheets for site and professional review.">
    <div className="grid gap-4 lg:grid-cols-[minmax(220px,280px)_minmax(0,1fr)]">
      <section className="rounded-xl border border-hairline bg-panel p-4" aria-labelledby="drawing-set-heading">
        <div className="flex items-center justify-between gap-3"><h2 id="drawing-set-heading" className="text-[13px] font-semibold text-ink">Drawing set</h2><span className="font-data text-[10px] text-mute">{sheets.length} sheets</span></div>
        <div className="mt-3 divide-y divide-hairline border-y border-hairline">{sheets.map((sheet) => <button key={sheet.id} onClick={() => { setSelectedSheetId(sheet.id); setOpenSheet(false) }} aria-pressed={selectedSheet.id === sheet.id} className={`block w-full px-1 py-3 text-left ${selectedSheet.id === sheet.id ? 'text-ink' : 'text-ink-soft'}`}><div className="flex items-start justify-between gap-3"><span className="font-data text-[10px] text-mute">{sheet.id}</span><span className="font-data text-[10px] text-mute">{sheet.count}</span></div><p className="mt-1 text-[12px] font-medium">{sheet.title}</p><p className="mt-0.5 text-[10.5px] text-mute">{sheet.summary}</p></button>)}</div>
        <button onClick={() => setOpenSheet((current) => !current)} className="mt-4 w-full rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white hover:opacity-85">{openSheet ? 'Close sheet' : 'Open sheet'}</button>
      </section>
      {!openSheet ? <section className="drawing-sheet flex min-h-[320px] flex-col justify-between rounded-sm border border-line bg-panel p-5 shadow-hairline sm:p-8" aria-label={`${selectedSheet.id} preview`}><div><div className="flex items-start justify-between gap-4 border-b-2 border-ink pb-4"><div><p className="text-[10px] text-mute">{selectedSheet.id}</p><h2 className="mt-1 text-xl font-semibold tracking-tight">{selectedSheet.title}</h2></div><p className="font-data text-[10px] text-mute">{selectedSheet.count} records</p></div><p className="mt-5 text-[12px] text-ink-soft">{selectedSheet.summary}.</p><FactStrip items={[{ label: 'Sections', value: String(selectedSheet.sections.length) }, { label: 'Records', value: String(selectedSheet.count) }, { label: 'Status', value: selectedSheet.count ? 'Ready' : 'Empty' }]} /></div><p className="text-[11px] text-mute">Open the sheet to inspect the schedule.</p></section> : <section className="drawing-sheet rounded-sm border border-line bg-panel p-5 shadow-hairline sm:p-8" aria-label={`${selectedSheet.id} sheet`}><div className="flex items-end justify-between gap-4 border-b-2 border-ink pb-4"><div><p className="text-[10px] text-mute">{selectedSheet.id}</p><p className="mt-1 text-xl font-semibold tracking-tight">{scene.name}</p><p className="mt-1 text-[11px] text-mute">{selectedSheet.title} · review before construction</p></div><p className="font-data text-[11px]">{selectedSheet.id}</p></div><div className="mt-7 grid gap-8 md:grid-cols-2">{selectedSheet.sections.map((section) => <Schedule key={section.title} title={section.title} headers={section.headers} rows={section.rows} />)}</div></section>}
    </div>
    <div className="mt-5 flex flex-wrap justify-end gap-2"><button onClick={() => downloadIssuePackage(scene)} className="flex items-center gap-2 rounded-lg border border-hairline bg-panel px-4 py-2 text-[12px] text-ink-soft hover:border-line hover:text-ink"><Download className="h-3.5 w-3.5" /> Export package</button><button onClick={() => window.print()} className="flex items-center gap-2 rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white hover:opacity-85"><Printer className="h-3.5 w-3.5" /> Print / PDF</button></div>
  </PanelShell>
}

export function RendersStage() {
  const { renders, requestCapture } = useExperiment()
  return <PanelShell title="Renders" subtitle="Capture Pascal’s real camera, or deliberately send that view through Wright’s paid render pipeline."><div className="flex flex-wrap gap-2"><button onClick={() => requestCapture(false)} className="flex items-center gap-2 rounded-lg border border-hairline bg-panel px-4 py-2 text-[12px] text-ink-soft hover:border-line hover:text-ink"><ImagePlus className="h-3.5 w-3.5" /> Capture viewport</button><button onClick={() => requestCapture(true)} className="flex items-center gap-2 rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white hover:opacity-85"><ImageIcon className="h-3.5 w-3.5" /> Create render</button></div><p className="mt-3 text-[11px] text-mute">AI rendering is paid and always asks for confirmation. Opening this view never submits a job.</p><div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{renders.map((render) => <figure key={render.id} className="overflow-hidden rounded-xl border border-hairline bg-panel"><img src={render.url} alt="Wright render" loading="lazy" decoding="async" className="aspect-video w-full bg-inset object-cover" /><figcaption className="p-3 text-[11px] text-mute"><span className="text-ink-soft">{render.mode === 'ai' ? 'AI render' : 'Pascal viewport'}</span> · <span className="font-data">{new Date(render.createdAt).toLocaleTimeString()}</span></figcaption></figure>)}</div>{!renders.length && <EmptyState title="No captures yet" body="Frame the room in the viewport, then capture exactly what you see." />}</PanelShell>
}

function ReadinessGroup({ title, owner, items, empty }: { title: string; owner: string; items: string[]; empty: string }) {
  return <section className="rounded-xl border border-hairline bg-panel p-5">
    <div className="flex items-center justify-between gap-3"><h2 className="text-[13px] font-semibold text-ink">{title}</h2><span className={`rounded-md px-2 py-0.5 font-data text-[10px] ${items.length ? 'bg-gold-wash text-brass-deep' : 'bg-inset text-mute'}`}>{items.length}</span></div>
    <p className="mt-1 text-[11px] text-mute">{owner}</p>
    {items.length
      ? <ul className="mt-3 space-y-2 text-[12px] leading-5 text-ink-soft">{items.map((item) => <li key={item} className="flex gap-2"><span aria-hidden="true" className="text-mute">—</span><span>{item}</span></li>)}</ul>
      : <p className="mt-3 text-[12px] leading-5 text-mute">{empty}</p>}
  </section>
}

export function BuildStage() {
  const { scene } = useExperiment()
  const bill = billFor(scene)
  const readiness = roomReadiness(scene)
  const needsYou = [
    ...(scene.items.length === 0 ? ['No products have been placed in this home yet.'] : []),
    ...readiness.filter((room) => !room.complete).map((room) => `${room.name}: decide ${room.missing.length ? room.missing.join(', ') : 'the room programme'}.`),
  ]
  const needsWright = bill.unpriced ? [`${bill.unpriced} specification${bill.unpriced === 1 ? '' : 's'} need a current price or supplier quote before this home can be quoted.`] : []
  const needsExpert = (scene.annotations ?? []).filter((annotation) => annotation.kind === 'remove_wall').map((annotation) => `Wall removal (${annotation.wallId ?? 'room'}) requires structural verification by a licensed engineer.`)
  const waiting: string[] = []
  const roomsComplete = readiness.filter((room) => room.complete).length
  const priced = bill.lines.length - bill.unpriced
  const keptItems = scene.items.filter((item) => item.retained === true)
  const brief = readEditorialBrief()
  const openChecks = needsYou.length + needsWright.length + needsExpert.length + waiting.length
  return <PanelShell title="Build" subtitle="Work packages for site.">
    <DerivedWorkPackages scene={scene} />
    <details className="mt-7 rounded-xl border border-hairline bg-panel px-4 py-3">
      <summary className="cursor-pointer text-[12px] font-medium text-ink">Review checks · {openChecks ? `${openChecks} open` : 'ready'}</summary>
      <div className="mt-4">
        <FactStrip items={[{ label: 'Rooms ready', value: `${roomsComplete} / ${readiness.length}` }, { label: 'Products', value: String(scene.items.length) }, { label: 'Priced', value: `${priced} / ${bill.lines.length}` }]} />
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <ReadinessGroup title="Needs you" owner="Customer decisions" items={needsYou} empty="No open decisions." />
          <ReadinessGroup title="Needs Wright" owner="Sourcing and pricing" items={needsWright} empty="No open pricing work." />
          <ReadinessGroup title="Needs expert" owner="Professional review" items={needsExpert} empty="No expert review open." />
          <ReadinessGroup title="Waiting outside Wright" owner="Suppliers and approvals" items={waiting} empty="Nothing waiting." />
        </div>
        <div className="mt-4 border-t border-hairline pt-4">
          <div className="flex items-center justify-between gap-3"><h2 className="text-[12px] font-semibold text-ink">Protected choices</h2><span className="font-data text-[10px] text-mute">{(brief ? 1 : 0) + keptItems.length}</span></div>
          {brief || keptItems.length > 0
            ? <div className="mt-3 flex flex-wrap gap-2">{brief && <span className="rounded-md bg-gold-wash px-2.5 py-1 text-[11px] text-brass-deep">Direction · {brief.collectionName}</span>}{keptItems.map((item) => <span key={item.id} className="rounded-md bg-inset px-2.5 py-1 text-[11px] text-ink-soft">Keep · {item.product?.title ?? item.assetKey}</span>)}</div>
            : <p className="mt-2 text-[11px] text-mute">None yet. Approve a direction or mark an item Keep in Design.</p>}
        </div>
        <p className="mt-4 text-[11px] leading-5 text-mute">Customer approval and professional review remain separate records.</p>
      </div>
    </details>
    <div className="mt-6 flex justify-end gap-2"><button onClick={() => downloadIssuePackage(scene)} className="flex items-center gap-2 rounded-lg border border-hairline bg-panel px-4 py-2 text-[12px] text-ink-soft hover:border-line hover:text-ink"><Download className="h-3.5 w-3.5" /> Export package</button><button onClick={() => window.print()} className="flex items-center gap-2 rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white hover:opacity-85"><Printer className="h-3.5 w-3.5" /> Print / PDF</button></div>
  </PanelShell>
}

const CATEGORY_LABELS: Record<string, string> = { living: 'Living room', bedroom: 'Bedroom', dining: 'Dining', kitchen: 'Kitchen', bathroom: 'Bathroom', office: 'Office', hall: 'Hall' }
function friendlyCategory(category: string): string {
  return CATEGORY_LABELS[category] ?? category.charAt(0).toUpperCase() + category.slice(1)
}

export function PlanStage() {
  const { scene, setStage } = useExperiment()
  const rooms = scene.zones.length
  const walls = scene.walls.length
  const openings = scene.openings.length
  const exterior = scene.walls.filter((wall) => wall.exterior).length
  const readiness = roomReadiness(scene)
  return <PanelShell title="Confirm the measured plan" subtitle="Plan · Is this really your apartment? Confirm the facts Wright cannot safely assume before detailed design.">
    <div className="grid gap-3 md:grid-cols-3"><Metric label="Rooms" value={String(rooms)} /><Metric label="Walls" value={`${walls} (${exterior} exterior)`} /><Metric label="Openings" value={String(openings)} /></div>
    <div className="mt-7 grid gap-4 lg:grid-cols-3">
      <section className="rounded-xl border border-hairline bg-panel p-5"><div className="flex items-center justify-between"><h2 className="text-[13px] font-semibold text-ink">Confirmed</h2><span className="rounded-md bg-inset px-2 py-0.5 font-data text-[10px] text-ink-soft">from your model</span></div><ul className="mt-3 space-y-2 text-[12px] leading-5 text-ink-soft">{scene.zones.length ? scene.zones.map((zone) => <li key={zone.id} className="flex items-center justify-between gap-3 border-b border-hairline pb-2 last:border-0"><span>{zone.name}</span><span className="font-data text-[11px] text-mute">{polygonArea(zone.polygon).toFixed(1)} m²</span></li>) : <li>No rooms in this shell yet.</li>}</ul></section>
      <section className="rounded-xl border border-hairline bg-panel p-5"><div className="flex items-center justify-between"><h2 className="text-[13px] font-semibold text-ink">Needs confirmation</h2><span className="rounded-md bg-inset px-2 py-0.5 font-data text-[10px] text-ink-soft">0 open</span></div><p className="mt-3 text-[12px] leading-5 text-mute">Measured-intake uncertainty flags — a wall length Wright cannot assume, an ambiguous room role, an opening width — are captured during Wright’s guided or on-site measurement. This prototype loaded a fully-specified shell, so none are open. Each flag will point to the exact wall, opening or room and offer <span className="text-ink-soft">measure</span>, <span className="text-ink-soft">correct</span>, <span className="text-ink-soft">request help</span>, or <span className="text-ink-soft">defer</span>.</p></section>
      <section className="rounded-xl border border-hairline bg-panel p-5"><div className="flex items-center justify-between"><h2 className="text-[13px] font-semibold text-ink">Professional review</h2><span className="rounded-md bg-inset px-2 py-0.5 font-data text-[10px] text-ink-soft">as needed</span></div><p className="mt-3 text-[12px] leading-5 text-mute">Structural and MEP judgements (a possible load-bearing wall, a relocated wet area) are routed to a Wright expert. Their review is a separate record from your own confirmation.</p></section>
    </div>
    {scene.zones.length > 0 && <div className="mt-7"><h2 className="text-[13px] font-semibold text-ink">Rooms in this plan</h2><div className="mt-3 overflow-x-auto rounded-xl border border-hairline bg-panel"><table className="min-w-[560px] w-full text-left text-[12px]"><thead className="bg-inset/70 text-[10px] uppercase tracking-[0.08em] text-mute"><tr><th className="px-4 py-3">Room</th><th>Type</th><th>Area</th><th className="px-4">Programme</th></tr></thead><tbody>{scene.zones.map((zone) => { const room = readiness.find((entry) => entry.zoneId === zone.id); const decided = room ? room.present.length : 0; const total = room ? room.present.length + room.missing.length : 0; return <tr key={zone.id} className="border-t border-hairline"><td className="px-4 py-3 font-medium text-ink">{zone.name}</td><td className="text-mute">{friendlyCategory(zone.category)}</td><td className="font-data text-[11px]">{polygonArea(zone.polygon).toFixed(1)} m²</td><td className="px-4">{total === 0 ? <span className="text-mute">—</span> : room && room.missing.length === 0 ? <span className="text-ink-soft">All roles decided</span> : <span className="text-brass-deep">{decided}/{total} · needs {room!.missing.slice(0, 2).join(', ')}{room!.missing.length > 2 ? '…' : ''}</span>}</td></tr> })}</tbody></table></div></div>}
    <div className="mt-6 flex flex-wrap items-center gap-3"><button onClick={() => setStage('references')} className="flex-none rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white hover:opacity-85">Continue to Direction</button><p className="min-w-0 flex-1 text-[11.5px] leading-5 text-mute">Continue is blocked only by issues that would make the next stage unsafe — deferred items travel with the project and stay visible on the Project Path.</p></div>
  </PanelShell>
}

export function HandoverStage() {
  const { scene } = useExperiment()
  const [busy, setBusy] = useState(false)
  const [, setTick] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const doc = currentProject()
  const summary = doc ? assembleHandover({ graphRevision: doc.graphRevision, bindings: doc.bindings ?? [], issues: doc.issues ?? [], changeOrders: doc.changeOrders ?? [], workPackages: doc.workPackages ?? [], handover: doc.handover }) : null
  const started = !!summary && summary.packagesTotal > 0
  const egp = (value: number) => `EGP ${Math.round(value).toLocaleString()}`
  const banner = !summary ? null
    : summary.accepted ? { tone: 'done', text: 'You have accepted this home. The finished-home record is final.' }
    : started && summary.readyForAcceptance ? { tone: 'ready', text: 'Every package is accepted and no defects are outstanding — the home is ready for your acceptance.' }
    : started ? { tone: 'blocked', text: `${summary.outstanding.length} item${summary.outstanding.length === 1 ? '' : 's'} outstanding before you can accept.` }
    : { tone: 'idle', text: 'Handover opens after Build milestones are accepted. Below is the baseline record you can already export.' }
  const acceptHome = async () => {
    const current = currentProject()
    if (!current || busy) return
    const { transaction, ready } = buildAcceptHandoverTransaction(current)
    if (!ready) { setError('Not ready yet — resolve the outstanding items first.'); return }
    setBusy(true); setError(null)
    try { await saveProjectTransaction(transaction); setTick((value) => value + 1) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Acceptance could not be recorded.') }
    finally { setBusy(false) }
  }
  return <PanelShell title="Finished-home record" subtitle="Handover · Is the home actually complete, and what record do you keep?">
    {banner && <div className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-[12.5px] ${banner.tone === 'ready' || banner.tone === 'done' ? 'border-brass/40 bg-gold-wash text-brass-deep' : banner.tone === 'blocked' ? 'border-line bg-inset/60 text-ink-soft' : 'border-hairline bg-panel text-mute'}`}><span className="font-medium">{banner.text}</span></div>}
    {summary && !summary.accepted && summary.readyForAcceptance && <div className="mt-3 flex flex-wrap items-center gap-3"><button onClick={() => void acceptHome()} disabled={busy} className="flex-none rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white hover:opacity-85 disabled:opacity-50">{busy ? 'Recording…' : 'Accept the finished home'}</button><span className="text-[11px] text-mute">Records your acceptance and the reconciled final cost at the as-built revision.</span></div>}
    {error && <p role="alert" className="mt-2 text-[11.5px] text-destructive">{error}</p>}
    {summary && <div className="mt-5 grid gap-3 md:grid-cols-4"><Metric label="As-built revision" value={`rev ${summary.asBuiltRevision}`} /><Metric label="Final cost" value={egp(summary.finalCostEgp)} /><Metric label="Open defects" value={String(summary.defects.open)} /><Metric label="Packages accepted" value={`${summary.packagesComplete} / ${summary.packagesTotal}`} /></div>}
    {summary && summary.outstanding.length > 0 && <div className="mt-4 rounded-xl border border-hairline bg-panel p-5"><h2 className="text-[13px] font-semibold text-ink">Before acceptance</h2><ul className="mt-3 space-y-2 text-[12px] leading-5 text-ink-soft">{summary.outstanding.map((line) => <li key={line} className="flex gap-2"><span aria-hidden="true" className="text-mute">—</span><span>{line}</span></li>)}</ul></div>}

    <h2 className="mt-7 text-[13px] font-semibold text-ink">What the finished-home record contains</h2>
    <div className="mt-3 grid gap-4 md:grid-cols-2">
      {[['Completion review', 'The whole-home walkthrough against the approved as-built revision.'], ['Defects & punch list', 'Open, resolved, and customer-accepted defects, each tied to a room and site proof.'], ['Final cost', 'Reconciled bill: committed products plus approved change-order deltas against budget.'], ['Warranties & product records', 'Exact products, warranties, and maintenance profiles for what was installed.'], ['As-built revision', 'The frozen graph revision that matches the delivered home.'], ['Acceptance & export', 'Your recorded acceptance, outstanding obligations, and full export / delete access.']].map(([title, body]) => <section key={title} className="rounded-xl border border-hairline bg-panel p-5"><h2 className="text-[13px] font-semibold text-ink">{title}</h2><p className="mt-2 text-[12px] leading-5 text-mute">{body}</p></section>)}
    </div>

    <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-hairline bg-panel p-5">
      <div className="min-w-0 flex-1"><h2 className="text-[13px] font-semibold text-ink">Your record — available now</h2><p className="mt-1 text-[12px] leading-5 text-mute">Export the full project package (rooms, products, drawings, schedules, construction intent) at any time. Deleting the home is always available from your homes list — Wright never locks your record.</p></div>
      <button onClick={() => downloadIssuePackage(scene)} className="flex-none inline-flex items-center gap-2 rounded-lg border border-hairline bg-panel px-4 py-2 text-[12px] text-ink-soft hover:border-line hover:text-ink"><Download className="h-3.5 w-3.5" /> Export project record</button>
    </div>
  </PanelShell>
}

function DirectionSummary({ onRefine }: { onRefine: () => void }) {
  const brief = readEditorialBrief()
  if (!brief) {
    return <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-line bg-panel/50 px-5 py-8">
      <div><p className="font-data text-[10px] tracking-[0.08em] text-mute">APPROVED DIRECTION</p><p className="mt-1 text-[14px] font-semibold text-ink">No direction approved yet</p><p className="mt-1 max-w-md text-[12px] leading-5 text-mute">Wright learns your taste through comparative choices, then proposes two or three attainable whole-home directions. Approving one creates protected decisions Wright must preserve.</p></div>
      <button onClick={onRefine} className="rounded-lg bg-ink px-4 py-2 text-[12px] font-medium text-white hover:opacity-85">Find your direction</button>
    </div>
  }
  const swatches: [string, { name: string; color: string }][] = [['Floor', brief.palette.floor as { name: string; color: string }], ['Wall', brief.palette.wall as { name: string; color: string }], ['Accent', brief.palette.accent as { name: string; color: string }]]
  const approved = new Date(brief.completedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  return <section className="rounded-xl border border-hairline bg-panel p-5 sm:p-6">
    <div className="flex items-start justify-between gap-4">
      <div><p className="font-data text-[10px] tracking-[0.08em] text-mute">APPROVED DIRECTION</p><h2 className="mt-1 text-[20px] font-semibold tracking-[-0.01em] text-ink">{brief.collectionName}</h2></div>
      <button onClick={onRefine} className="flex-none rounded-lg border border-hairline bg-panel px-3 py-1.5 text-[11.5px] text-ink-soft hover:border-line hover:text-ink">Refine direction</button>
    </div>
    <p className="mt-3 max-w-2xl text-[13px] leading-6 text-ink-soft">{brief.summary}</p>
    <div className="mt-5 flex flex-wrap gap-4">{swatches.map(([role, material]) => <div key={role} className="flex items-center gap-2.5"><span className="h-9 w-9 flex-none rounded-md border border-line" style={{ backgroundColor: material.color }} /><div className="leading-tight"><p className="text-[9.5px] uppercase tracking-[0.06em] text-mute">{role}</p><p className="text-[12px] text-ink">{material.name}</p></div></div>)}</div>
    {brief.referenceLabels.length > 0 && <div className="mt-5"><p className="text-[11px] text-mute">The choices behind this direction</p><div className="mt-2 flex flex-wrap gap-2">{brief.referenceLabels.map((label) => <span key={label} className="rounded-md bg-inset px-2.5 py-1 text-[11.5px] text-ink-soft">{label}</span>)}</div></div>}
    <p className="mt-5 border-t border-hairline pt-3 text-[11px] leading-5 text-mute">Approved {approved} · protected as design decisions Wright must preserve. {brief.provenance.note}</p>
  </section>
}

function FactStrip({ items }: { items: { label: string; value: string }[] }) {
  return <dl className="mt-4 grid grid-cols-1 divide-y divide-hairline border-y border-hairline sm:grid-cols-3 sm:divide-x sm:divide-y-0">
    {items.map((item) => <div key={item.label} className="px-1 py-3 first:pl-0 sm:px-4 sm:first:pl-0"><dt className="text-[10.5px] text-mute">{item.label}</dt><dd className="mt-1 font-data text-[15px] text-ink">{item.value}</dd></div>)}
  </dl>
}
function Metric({ label, value }: { label: string; value: string }) { return <div className="rounded-xl border border-hairline bg-panel p-4"><p className="text-[11px] text-mute">{label}</p><p className="mt-2 font-data text-[19px] font-medium tracking-tight text-ink">{value}</p></div> }
function EmptyState({ title, body }: { title: string; body: string }) { return <div className="mt-7 rounded-xl border border-dashed border-line bg-panel/50 px-5 py-10 text-center"><p className="text-[13px] font-medium text-ink">{title}</p><p className="mx-auto mt-1 max-w-sm text-[12px] leading-5 text-mute">{body}</p></div> }
function Schedule({ title, headers, rows }: { title: string; headers?: string[]; rows: string[][] }) { return <section><h2 className="border-b border-ink pb-2 text-[12px] font-semibold">{title}</h2>{rows.length ? <div className="overflow-x-auto"><table className="mt-2 min-w-full text-left text-[10.5px]">{headers && <thead><tr className="border-b border-hairline text-[9.5px] text-mute">{headers.map((header) => <th key={header} className="py-2 pr-3 font-medium">{header}</th>)}</tr></thead>}<tbody>{rows.map((row, index) => <tr key={`${title}-${index}`} className="border-b border-hairline">{row.map((cell, cellIndex) => <td key={cellIndex} className={`py-2 pr-3 ${cellIndex > 1 ? 'font-data text-mute' : ''}`}>{cell}</td>)}</tr>)}</tbody></table></div> : <p className="py-5 text-[11px] text-mute">No entries yet.</p>}</section> }
