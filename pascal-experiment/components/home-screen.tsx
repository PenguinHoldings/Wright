'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowUpRight, FileUp, House, LogOut, Pencil, Plus, Trash2, X } from 'lucide-react'
import { createProject, deleteProject, listProjects, renameProject, type ProjectSummary } from '@/lib/project-client'
import { useAuth } from './auth-provider'
import WrightMark from './wright-mark'

type DialogState =
  | { kind: 'create'; mode: 'blank' | 'example' }
  | { kind: 'rename'; project: ProjectSummary }
  | { kind: 'delete'; project: ProjectSummary }
  | null

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: new Date(value).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }).format(new Date(value))
}

function money(value: number | null): string {
  return value == null ? 'Not set' : `EGP ${Math.round(value).toLocaleString()}`
}

// The next consequential action for a home, derived from its summary — the R1.01
// "what needs me next?" signal. No vanity metric outranks it.
function nextAction(project: ProjectSummary): { label: string; text: string; needs: boolean } {
  if (project.room_count === 0) return { label: 'Needs you', text: 'Add your measured rooms in Plan', needs: true }
  if (project.unresolved_count > 0) return { label: 'Needs you', text: `Confirm ${project.unresolved_count} unresolved ${project.unresolved_count === 1 ? 'decision' : 'decisions'}`, needs: true }
  if (project.budget_egp == null) return { label: 'Buy', text: 'Set a budget to price the home', needs: false }
  return { label: 'Design', text: 'Continue designing your home', needs: false }
}

export default function HomeScreen() {
  const router = useRouter()
  const params = useSearchParams()
  const { email, signOut } = useAuth()
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState>(params.get('new') === '1' ? { kind: 'create', mode: 'blank' } : null)
  const [name, setName] = useState('My apartment')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    try { setProjects(await listProjects()) }
    catch { setError('Your homes could not be reached. Check the connection and try again.') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  const openCreate = (mode: 'blank' | 'example') => {
    setName(mode === 'example' ? 'Example apartment' : 'My apartment')
    setDialog({ kind: 'create', mode })
  }

  const submit = async () => {
    if (!dialog || busy) return
    setBusy(true); setError(null)
    try {
      if (dialog.kind === 'create') {
        const project = await createProject(name.trim() || 'Untitled home', dialog.mode)
        router.push(`/projects/${project.id}`)
        return
      }
      if (dialog.kind === 'rename') {
        const updated = await renameProject(
          dialog.project.id,
          name.trim() || 'Untitled home',
          dialog.project.graph_revision,
          dialog.project.domain_revision,
        )
        setProjects((current) => current.map((project) => project.id === updated.id ? {
          ...project,
          name: updated.name,
          updated_at: updated.updated_at,
          graph_revision: updated.scene.graphRevision,
          domain_revision: updated.scene.domainRevision,
        } : project))
      } else {
        await deleteProject(dialog.project.id)
        setProjects((current) => current.filter((project) => project.id !== dialog.project.id))
      }
      setDialog(null)
    } catch { setError('That change was not saved. Check the connection and try again.') }
    finally { setBusy(false) }
  }

  const totalRooms = useMemo(() => projects.reduce((sum, project) => sum + project.room_count, 0), [projects])

  return (
    <main className="h-dvh overflow-y-auto bg-ground text-ink">
      <header className="sticky top-0 z-20 border-b border-hairline bg-ground/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center px-6 lg:px-8">
          <a href="/" className="flex items-center gap-2.5 text-[14px] font-semibold tracking-[-.015em]"><WrightMark className="h-4 w-4 text-brass" /> Wright</a>
          <div className="ml-auto flex items-center gap-2">
            {email && (
              <>
                <span className="hidden max-w-52 truncate text-[11px] text-mute sm:block">{email}</span>
                <button onClick={() => void signOut()} title="Sign out" aria-label="Sign out" className="rounded-lg p-2 text-mute hover:bg-inset hover:text-ink"><LogOut className="h-3.5 w-3.5" /></button>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1180px] px-6 pb-24 pt-16 lg:px-8 lg:pt-24">
        <section className="grid items-end gap-10 border-b border-line pb-14 lg:grid-cols-[1fr_23rem]">
          <div><p className="font-data text-[10px] uppercase tracking-[.16em] text-brass">Your homes</p><h1 className="mt-5 max-w-3xl text-[clamp(2.8rem,6.4vw,5.8rem)] font-medium leading-[.94] tracking-[-.058em]">From first plan<br />to finished home.</h1></div>
          <div className="pb-1"><p className="text-[14px] leading-6 text-ink-soft">Start with measured rooms or explore a complete example. Every product, finish, price and drawing stays connected to the same home.</p>{!!projects.length && <p className="mt-5 font-data text-[10.5px] text-mute">{projects.length} {projects.length === 1 ? 'home' : 'homes'} · {totalRooms} measured {totalRooms === 1 ? 'room' : 'rooms'}</p>}</div>
        </section>

        <section aria-labelledby="start-home" className="py-12">
          <div className="mb-4"><p className="font-data text-[9.5px] uppercase tracking-[.14em] text-mute">Start</p><h2 id="start-home" className="mt-1 text-[17px] font-semibold tracking-[-.02em]">Bring in your apartment</h2></div>
          <div className="grid gap-3 md:grid-cols-3">
            <button onClick={() => openCreate('blank')} className="group min-h-40 rounded-2xl border border-line bg-panel p-5 text-left shadow-hairline transition hover:-translate-y-0.5 hover:border-brass/50 hover:shadow-md"><span className="grid h-9 w-9 place-items-center rounded-lg bg-ink text-white"><Plus className="h-4 w-4" /></span><p className="mt-8 text-[14px] font-semibold">Draw your rooms</p><p className="mt-1 text-[12px] leading-5 text-mute">Start honestly blank, then enter the measured rooms and openings.</p></button>
            <button onClick={() => openCreate('example')} className="group min-h-40 rounded-2xl border border-hairline bg-panel p-5 text-left transition hover:-translate-y-0.5 hover:border-line hover:shadow-hairline"><span className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-inset text-brass"><House className="h-4 w-4" /></span><p className="mt-8 text-[14px] font-semibold">Open an example</p><p className="mt-1 text-[12px] leading-5 text-mute">Explore a measured two-room apartment before adding your own.</p></button>
            <div aria-disabled="true" className="min-h-40 rounded-2xl border border-dashed border-line bg-panel/50 p-5 text-left opacity-70"><span className="grid h-9 w-9 place-items-center rounded-lg border border-hairline bg-ground text-mute"><FileUp className="h-4 w-4" /></span><div className="mt-8 flex items-center gap-2"><p className="text-[14px] font-semibold">Upload a floor plan</p><span className="rounded-full bg-inset px-2 py-0.5 font-data text-[8.5px] uppercase tracking-wide text-mute">Coming next</span></div><p className="mt-1 text-[12px] leading-5 text-mute">Measured import stays unavailable until calibration and repair are real.</p></div>
          </div>
        </section>

        <section aria-labelledby="project-list" className="border-t border-hairline pt-10">
          <div className="flex items-end justify-between"><div><p className="font-data text-[9.5px] uppercase tracking-[.14em] text-mute">Continue</p><h2 id="project-list" className="mt-1 text-[17px] font-semibold tracking-[-.02em]">Your homes</h2></div><button onClick={() => openCreate('blank')} className="flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-2 text-[11.5px] hover:bg-inset"><Plus className="h-3.5 w-3.5" /> New home</button></div>
          {error && <div role="alert" className="mt-5 flex items-center justify-between gap-4 rounded-xl border border-destructive/20 bg-panel px-4 py-3 text-[12px] text-destructive"><span>{error}</span><button onClick={() => void load()} className="font-medium underline underline-offset-2">Try again</button></div>}
          {loading ? <div className="mt-5 grid gap-3 md:grid-cols-2"><div className="h-52 animate-pulse rounded-2xl bg-inset" /><div className="h-52 animate-pulse rounded-2xl bg-inset" /></div> : projects.length ? (
            <div className="mt-5 grid gap-3 md:grid-cols-2">{projects.map((project) => (
              <article key={project.id} className="group relative overflow-hidden rounded-2xl border border-hairline bg-panel transition hover:border-line hover:shadow-hairline">
                <button onClick={() => router.push(`/projects/${project.id}`)} className="block w-full p-5 text-left"><div className="flex items-start justify-between gap-4"><div className="min-w-0"><p className="truncate text-[16px] font-semibold tracking-[-.025em]">{project.name || 'Untitled home'}</p><p className="mt-1 font-data text-[10px] text-mute">ISSUE {String(project.graph_revision).padStart(2, '0')} · UPDATED {dateLabel(project.updated_at).toUpperCase()}</p></div><ArrowUpRight className="mt-0.5 h-4 w-4 text-mute transition group-hover:text-brass" /></div><div className="my-8 grid h-16 grid-cols-[1fr_1.5fr_.8fr] gap-1.5" aria-hidden="true"><span className="rounded-sm border border-line bg-ground" /><span className="rounded-sm border border-line bg-inset/70" /><span className="rounded-sm border border-line bg-ground" /></div><div className="grid grid-cols-3 border-t border-hairline pt-4 text-[10.5px]"><div><p className="text-mute">Rooms</p><p className="mt-1 font-data text-ink">{project.room_count || '—'}</p></div><div><p className="text-mute">Budget</p><p className="mt-1 truncate font-data text-ink">{money(project.budget_egp)}</p></div><div><p className="text-mute">Open issues</p><p className={`mt-1 font-data ${project.unresolved_count ? 'text-brass-deep' : 'text-ink'}`}>{project.unresolved_count}</p></div></div>{(() => { const next = nextAction(project); return <div className="mt-4 flex items-center gap-2 border-t border-hairline pt-3"><span className={`flex-none rounded-md px-1.5 py-0.5 font-data text-[9px] tracking-[0.04em] ${next.needs ? 'bg-gold-wash text-brass-deep' : 'bg-inset text-mute'}`}>{next.label.toUpperCase()}</span><span className="truncate text-[11px] text-ink-soft">{next.text}</span></div> })()}</button>
                <div className="absolute bottom-3 right-3 flex translate-y-1 gap-1 opacity-0 transition group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100"><button onClick={() => { setName(project.name); setDialog({ kind: 'rename', project }) }} title={`Rename ${project.name}`} aria-label={`Rename ${project.name}`} className="rounded-md border border-hairline bg-panel p-2 text-mute shadow-hairline hover:text-ink"><Pencil className="h-3 w-3" /></button><button onClick={() => setDialog({ kind: 'delete', project })} title={`Delete ${project.name}`} aria-label={`Delete ${project.name}`} className="rounded-md border border-hairline bg-panel p-2 text-mute shadow-hairline hover:text-destructive"><Trash2 className="h-3 w-3" /></button></div>
              </article>
            ))}</div>
          ) : <div className="mt-5 rounded-2xl border border-dashed border-line bg-panel/50 px-6 py-12 text-center"><p className="text-[14px] font-medium">No homes yet</p><p className="mt-1 text-[12px] text-mute">Draw your rooms or open the example apartment to begin.</p></div>}
        </section>
      </div>

      {dialog && <div role="dialog" aria-modal="true" aria-labelledby="project-dialog-title" className="fixed inset-0 z-50 grid place-items-center bg-ink/20 px-5 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setDialog(null) }}><section className="w-full max-w-md rounded-2xl border border-line bg-panel p-5 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><p className="font-data text-[9px] uppercase tracking-[.14em] text-brass">{dialog.kind === 'delete' ? 'Remove home' : dialog.kind === 'rename' ? 'Project name' : dialog.mode === 'example' ? 'Example apartment' : 'New home'}</p><h2 id="project-dialog-title" className="mt-2 text-[20px] font-semibold tracking-[-.03em]">{dialog.kind === 'delete' ? `Delete ${dialog.project.name}?` : dialog.kind === 'rename' ? 'Rename this home' : 'Name your home'}</h2></div><button onClick={() => setDialog(null)} disabled={busy} aria-label="Close" className="rounded-md p-1.5 text-mute hover:bg-inset hover:text-ink"><X className="h-4 w-4" /></button></div>{dialog.kind === 'delete' ? <p className="mt-4 text-[13px] leading-5 text-mute">This removes the project and its saved revisions. This action cannot be undone.</p> : <><label htmlFor="project-name" className="mt-5 block text-[11px] text-ink-soft">Home name</label><input id="project-name" autoFocus value={name} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void submit() }} className="mt-2 h-11 w-full rounded-lg border border-line bg-ground px-3 text-[13px] outline-none focus:border-brass" /></>}<div className="mt-6 flex justify-end gap-2"><button onClick={() => setDialog(null)} disabled={busy} className="rounded-lg border border-line px-4 py-2.5 text-[12px] hover:bg-inset">Cancel</button><button onClick={() => void submit()} disabled={busy || (dialog.kind !== 'delete' && !name.trim())} className={`rounded-lg px-4 py-2.5 text-[12px] font-medium text-white disabled:opacity-40 ${dialog.kind === 'delete' ? 'bg-destructive' : 'bg-ink'}`}>{busy ? 'Working…' : dialog.kind === 'delete' ? 'Delete home' : dialog.kind === 'rename' ? 'Save name' : 'Create home'}</button></div></section></div>}
    </main>
  )
}
