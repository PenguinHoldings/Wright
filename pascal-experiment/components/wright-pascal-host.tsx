'use client'

import '@/lib/bootstrap'
import { useCallback, useMemo, useRef, useState } from 'react'
import { Editor, ViewerToolbarLeft, ViewerToolbarRight } from '@pascal-app/editor'
import { emitter, useScene, type SceneGraph } from '@pascal-app/core'
import { Bot, Box, Hammer, PackageSearch, RotateCcw } from 'lucide-react'
import { ExperimentContext, type ReferenceCard, type RenderCard, type Stage } from './experiment-context'
import { BuildPanel, CatalogPanel, ChatPanel } from './sidebar-panels'
import { BillStage, BuildStage, DrawingsStage, ReferencesStage, RendersStage } from './stage-panels'
import { DEFAULT_SCENE } from '@/lib/default-scene'
import { clearLocalExperiment, loadAssets, loadExperiment, saveExperiment } from '@/lib/wright-api'
import { pascalToWright } from '@/lib/wright-pascal'
import { describeScene } from '@/lib/wright-scene'
import { setToolCatalog } from '@/lib/wright-tools'
import type { WrightAsset } from '@/lib/wright-types'

const SIDEBAR_TABS = [
  { id: 'wright-ai', label: 'Wright AI', component: ChatPanel, icon: <Bot className="h-5 w-5" />, mobileIcon: <Bot className="h-5 w-5" />, mobileDefaultSnap: 0.72 },
  { id: 'build', label: 'Build', component: BuildPanel, icon: <Hammer className="h-5 w-5" />, mobileIcon: <Hammer className="h-5 w-5" />, mobileDefaultSnap: 0.65 },
  { id: 'catalog', label: 'Catalog', component: CatalogPanel, icon: <PackageSearch className="h-5 w-5" />, mobileIcon: <PackageSearch className="h-5 w-5" />, mobileDefaultSnap: 0.72 },
]

async function uploadCapture(blob: Blob): Promise<string> {
  const form = new FormData()
  form.append('file', blob, 'pascal-viewport.jpg')
  const response = await fetch('/api/refs/upload', { method: 'POST', body: form })
  if (!response.ok) throw new Error('Could not upload the Pascal viewport capture')
  return (await response.json() as { url: string }).url
}

async function runRender(description: string, viewportUrl: string, references: string[]): Promise<string> {
  let job = await fetch('/api/jobs/render', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description, profile_id: localStorage.getItem('wright.pascal.profile') || 'japandi', viewport_image_url: viewportUrl, reference_urls: references, idempotency_key: `pascal_${Date.now()}` }),
  }).then(async (response) => {
    if (!response.ok) throw new Error((await response.json().catch(() => null))?.detail ?? `render returned ${response.status}`)
    return response.json() as Promise<{ id: string; status: string; result?: { image_url?: string }; error?: string }>
  })
  const started = Date.now()
  while (job.status === 'queued' || job.status === 'running') {
    if (Date.now() - started > 180_000) throw new Error('Render timed out after three minutes')
    await new Promise((resolve) => setTimeout(resolve, 1200))
    job = await fetch(`/api/jobs/${job.id}`).then((response) => response.json())
  }
  if (job.status === 'error') throw new Error(job.error || 'Render failed')
  if (!job.result?.image_url) throw new Error('Render completed without an image')
  return job.result.image_url
}

export default function WrightPascalHost() {
  const nodes = useScene((state) => state.nodes)
  const rootNodeIds = useScene((state) => state.rootNodeIds)
  const collections = useScene((state) => state.collections)
  const materials = useScene((state) => state.materials)
  const installedPlugins = useScene((state) => state.installedPlugins)
  const [assets, setAssets] = useState<WrightAsset[]>([])
  const [stage, setStage] = useState<Stage>('viewport')
  const [references, setReferences] = useState<ReferenceCard[]>(() => {
    if (typeof window === 'undefined') return []
    try { const parsed = JSON.parse(localStorage.getItem('wright.pascal.references') ?? '[]'); return Array.isArray(parsed) ? parsed : [] } catch { return [] }
  })
  const [renders, setRenders] = useState<RenderCard[]>([])
  const [budget, setBudget] = useState<number | null>(() => {
    if (typeof window === 'undefined') return null
    const value = Number(localStorage.getItem('wright.pascal.budget'))
    return Number.isFinite(value) && value > 0 ? value : null
  })
  const [source, setSource] = useState('loading project…')
  const [saveStatus, setSaveStatus] = useState('loading')
  const loadRef = useRef<Promise<SceneGraph> | null>(null)
  const captureIntent = useRef<'viewport' | 'ai' | null>(null)

  const graph = useMemo<SceneGraph>(() => ({ nodes, rootNodeIds, collections, materials, installedPlugins }), [nodes, rootNodeIds, collections, materials, installedPlugins])
  const scene = useMemo(() => Object.keys(nodes).length ? pascalToWright(graph) : DEFAULT_SCENE, [graph, nodes])

  const onLoad = useCallback(async () => {
    if (!loadRef.current) {
      loadRef.current = loadAssets().then(async (catalog) => {
        setAssets(catalog); setToolCatalog(catalog)
        const loaded = await loadExperiment(catalog)
        setSource(loaded.source); setSaveStatus('saved')
        return loaded.graph
      })
    }
    return loadRef.current
  }, [])

  const onSave = useCallback(async (next: SceneGraph, options?: { keepalive?: boolean }) => {
    setSaveStatus('saving')
    await saveExperiment(next, options)
    setSaveStatus('saved')
  }, [])

  const requestCapture = useCallback((withAi = false) => {
    if (withAi && !window.confirm('This submits one paid FAL image render. Expected external cost is typically a few cents; allow up to US$0.15 for this experiment run. Continue?')) return
    captureIntent.current = withAi ? 'ai' : 'viewport'
    setStage('renders')
    emitter.emit('camera-controls:generate-thumbnail', { projectId: 'wright-pascal-experiment', captureMode: 'viewport' })
  }, [])

  const onThumbnailCapture = useCallback(async (blob: Blob) => {
    const intent = captureIntent.current
    if (!intent) return
    captureIntent.current = null
    const localUrl = URL.createObjectURL(blob)
    setRenders((current) => [{ id: `viewport_${Date.now()}`, url: localUrl, createdAt: Date.now(), mode: 'viewport' }, ...current])
    if (intent !== 'ai') return
    try {
      const viewportUrl = await uploadCapture(blob)
      const imageUrl = await runRender(describeScene(pascalToWright({
        nodes: useScene.getState().nodes,
        rootNodeIds: useScene.getState().rootNodeIds,
        collections: useScene.getState().collections,
        materials: useScene.getState().materials,
        installedPlugins: useScene.getState().installedPlugins,
      })), viewportUrl, references.filter((reference) => reference.pinned && /^https?:/.test(reference.url)).map((reference) => reference.url).slice(0, 3))
      setRenders((current) => [{ id: `ai_${Date.now()}`, url: imageUrl, createdAt: Date.now(), mode: 'ai' }, ...current])
    } catch (error) {
      window.alert(error instanceof Error ? error.message : String(error))
    }
  }, [references])

  const stageOverlay = stage === 'references' ? <ReferencesStage />
    : stage === 'bill' ? <BillStage />
    : stage === 'drawings' ? <DrawingsStage />
    : stage === 'renders' ? <RendersStage />
    : stage === 'build' ? <BuildStage />
    : undefined

  const context = useMemo(() => ({ scene, assets, stage, setStage, references, setReferences: (next: React.SetStateAction<ReferenceCard[]>) => setReferences((current) => {
    const value = typeof next === 'function' ? next(current) : next
    localStorage.setItem('wright.pascal.references', JSON.stringify(value))
    return value
  }), renders, setRenders, budget, setBudget, requestCapture, saveStatus, source }), [scene, assets, stage, references, renders, budget, requestCapture, saveStatus, source])

  return (
    <ExperimentContext.Provider value={context}>
      <main className="relative h-screen w-screen overflow-hidden bg-background text-foreground">
        <Editor
          layoutVersion="v2"
          projectId="wright-pascal-experiment"
          sidebarTabs={SIDEBAR_TABS}
          navbarSlot={<WrightNavbar stage={stage} setStage={setStage} source={source} saveStatus={saveStatus} />}
          viewerToolbarLeft={<ViewerToolbarLeft />}
          viewerToolbarRight={<ViewerToolbarRight />}
          stageOverlay={stageOverlay}
          onLoad={onLoad}
          onSave={(next, options) => onSave(next as unknown as SceneGraph, options)}
          onSaveStatusChange={(status) => setSaveStatus(status)}
          onThumbnailCapture={onThumbnailCapture}
        />
      </main>
    </ExperimentContext.Provider>
  )
}

function WrightNavbar({ stage, setStage, source, saveStatus }: { stage: Stage; setStage: (stage: Stage) => void; source: string; saveStatus: string }) {
  const tabs: { id: Stage; label: string }[] = [
    { id: 'viewport', label: 'Viewport' }, { id: 'references', label: 'References' },
    { id: 'bill', label: 'Bill' }, { id: 'drawings', label: 'Drawings' },
    { id: 'renders', label: 'Renders' }, { id: 'build', label: 'Build' },
  ]
  return <nav className="flex h-full min-w-0 flex-1 items-center gap-4 px-2"><div className="flex items-center gap-2"><span className="grid h-7 w-7 place-items-center rounded-lg bg-[#d76840] text-white"><Box className="h-4 w-4" /></span><div className="leading-none"><p className="text-xs font-semibold">Wright × Pascal</p><p className="mt-1 max-w-36 truncate text-[9px] text-muted-foreground" title={source}>{source}</p></div></div><div className="flex min-w-0 flex-1 items-center justify-center gap-0.5 overflow-x-auto">{tabs.map((tab) => <button key={tab.id} onClick={() => setStage(tab.id)} className={`rounded-lg px-2.5 py-1.5 text-[11px] transition ${stage === tab.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>{tab.label}</button>)}</div><span className="whitespace-nowrap text-[10px] text-muted-foreground">{saveStatus}</span><button onClick={() => { if (window.confirm('Discard only the local Pascal experiment cache and reload from the isolated backend copy?')) { clearLocalExperiment(); location.reload() } }} title="Restart experiment import" className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground"><RotateCcw className="h-3.5 w-3.5" /></button></nav>
}
