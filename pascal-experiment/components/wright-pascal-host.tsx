'use client'

import '@/lib/bootstrap'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react'
import { Editor, ViewerToolbarLeft, ViewerToolbarRight, useEditor } from '@pascal-app/editor'
import { emitter, useScene, type SceneGraph } from '@pascal-app/core'
import { useViewer } from '@pascal-app/viewer'
import { Hammer, HelpCircle, Home, RotateCcw } from 'lucide-react'
import { ExperimentContext, type ReferenceCard, type RenderCard, type Stage } from './experiment-context'
import ChunkBoundary from './chunk-boundary'
import { EditorBootScreen, PanelSkeleton } from './loading-states'
import { DEFAULT_SCENE } from '@/lib/default-scene'
import { clearLocalProject, currentProject, loadAssets, loadProject, ProjectApiError, saveProject } from '@/lib/wright-api'
import { pascalToWright, sceneGraphSnapshot } from '@/lib/wright-pascal'
import { billFor, describeScene } from '@/lib/wright-scene'
import { dispatchToolsAsTurn, setToolCatalog } from '@/lib/wright-tools'
import type { WrightAsset } from '@/lib/wright-types'
import WrightMark from './wright-mark'
import type { EditorialBrief } from '@/lib/editorial-brief'
import { applyWrightViewerQuality, WRIGHT_DISABLE_PASCAL_POST_FX } from '@/lib/viewer-quality'
import { registerWrightGraphMaterials } from '@/lib/wright-material-library'
import { hasCompletedWorkspaceTutorial } from './workspace-tutorial'

const LazyChatPanel = lazy(() => import('./chat-panel'))
const LazyDesignPanel = lazy(() => import('./sidebar-panels').then((module) => ({ default: module.DesignPanel })))
const LazyBuildPanel = lazy(() => import('./sidebar-panels').then((module) => ({ default: module.BuildPanel })))
const LazyReferencesStage = lazy(() => import('./stage-panels').then((module) => ({ default: module.ReferencesStage })))
const LazyBillStage = lazy(() => import('./stage-panels').then((module) => ({ default: module.BillStage })))
const LazyDrawingsStage = lazy(() => import('./stage-panels').then((module) => ({ default: module.DrawingsStage })))
const LazyRendersStage = lazy(() => import('./stage-panels').then((module) => ({ default: module.RendersStage })))
const LazyBuildStage = lazy(() => import('./stage-panels').then((module) => ({ default: module.BuildStage })))
const LazyPlanStage = lazy(() => import('./stage-panels').then((module) => ({ default: module.PlanStage })))
const LazyHandoverStage = lazy(() => import('./stage-panels').then((module) => ({ default: module.HandoverStage })))
const LazyEditorialOnboarding = lazy(() => import('./editorial-onboarding'))
const LazyWorkspaceTutorial = lazy(() => import('./workspace-tutorial'))

function DeferredSidebar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ChunkBoundary label={label}>
      <Suspense fallback={<div className="absolute inset-0 animate-pulse bg-ground p-4"><div className="h-4 w-28 rounded bg-inset" /><div className="mt-5 h-20 rounded-xl border border-hairline bg-panel" /><div className="mt-2 h-20 rounded-xl border border-hairline bg-panel" /></div>}>
        {children}
      </Suspense>
    </ChunkBoundary>
  )
}

function WrightAiSidebar() { return <DeferredSidebar label="Wright"><LazyChatPanel /></DeferredSidebar> }
function WrightDesignSidebar() { return <DeferredSidebar label="Design your home"><LazyDesignPanel /></DeferredSidebar> }
function PascalBuildSidebar() { return <DeferredSidebar label="Build tools"><LazyBuildPanel /></DeferredSidebar> }

// Chat-forward, per the cursor-style vision: Wright (chat) is the default left panel, with
// the design tools and advanced build tools alongside it.
const SIDEBAR_TABS = [
  { id: 'wright-ai', label: 'Wright', component: WrightAiSidebar, icon: <WrightMark />, mobileIcon: <WrightMark />, mobileDefaultSnap: 0.72 },
  { id: 'design', label: 'Design your home', component: WrightDesignSidebar, icon: <Home className="h-5 w-5" />, mobileIcon: <Home className="h-5 w-5" />, mobileDefaultSnap: 0.72 },
  { id: 'build', label: 'Advanced build tools', component: PascalBuildSidebar, icon: <Hammer className="h-5 w-5" />, mobileIcon: <Hammer className="h-5 w-5" />, mobileDefaultSnap: 0.65 },
]

function StageOverlay({ stage }: { stage: Stage }) {
  if (stage === 'viewport') return null
  const content = stage === 'references' ? <LazyReferencesStage />
    : stage === 'bill' ? <LazyBillStage />
    : stage === 'drawings' ? <LazyDrawingsStage />
    : stage === 'renders' ? <LazyRendersStage />
    : stage === 'plan' ? <LazyPlanStage />
    : stage === 'handover' ? <LazyHandoverStage />
    : <LazyBuildStage />
  return (
    <ChunkBoundary label={`${stage[0]?.toUpperCase()}${stage.slice(1)}`}>
      <Suspense fallback={<PanelSkeleton label={`Loading ${stage}`} />}>{content}</Suspense>
    </ChunkBoundary>
  )
}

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

export default function WrightPascalHost({ projectId }: { projectId: string }) {
  const nodes = useScene((state) => state.nodes)
  const rootNodeIds = useScene((state) => state.rootNodeIds)
  const collections = useScene((state) => state.collections)
  const materials = useScene((state) => state.materials)
  const installedPlugins = useScene((state) => state.installedPlugins)
  const activeSidebarPanel = useEditor((state) => state.activeSidebarPanel)
  const [assets, setAssets] = useState<WrightAsset[]>([])
  const [stage, setStage] = useState<Stage>('viewport')
  const [references, setReferences] = useState<ReferenceCard[]>([])
  const [renders, setRenders] = useState<RenderCard[]>([])
  const [budget, setBudget] = useState<number | null>(null)
  const [projectName, setProjectName] = useState('Opening home…')
  const [source, setSource] = useState('loading project…')
  const [saveStatus, setSaveStatus] = useState('loading')
  const [editorLoading, setEditorLoading] = useState(true)
  const [editorialBrief, setEditorialBrief] = useState<EditorialBrief | null>(null)
  const [directionOpen, setDirectionOpen] = useState(false)
  const [tutorialOpen, setTutorialOpen] = useState(false)
  const [loadMessage, setLoadMessage] = useState('Loading product catalog')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveIssue, setSaveIssue] = useState<'offline' | 'conflict' | null>(null)
  const loadRef = useRef<Promise<SceneGraph> | null>(null)
  const captureIntent = useRef<'viewport' | 'ai' | null>(null)
  const directionChecked = useRef(false)
  const loadedDirection = useRef<EditorialBrief | null>(null)

  const offerTutorial = useCallback(() => {
    if (!hasCompletedWorkspaceTutorial()) setTutorialOpen(true)
  }, [])

  const graph = useMemo<SceneGraph>(() => ({ nodes, rootNodeIds, collections, materials, installedPlugins }), [nodes, rootNodeIds, collections, materials, installedPlugins])
  const scene = useMemo(() => Object.keys(nodes).length ? pascalToWright(graph) : DEFAULT_SCENE, [graph, nodes])

  const onLoad = useCallback(async () => {
    if (!loadRef.current) {
      loadRef.current = loadAssets().then(async (catalog) => {
        setAssets(catalog); setToolCatalog(catalog); setLoadMessage('Opening your project')
        const loaded = await loadProject(catalog, projectId).catch((error) => {
          setLoadError(error instanceof ProjectApiError && error.status === 404 ? 'This home was not found or you no longer have access.' : 'This home could not be opened. Check the connection and try again.')
          throw error
        })
        setReferences(loaded.document.references.map(({ id, url, label, pinned }) => ({ id, url, label, pinned })))
        setBudget(loaded.document.brief.targetBudgetEgp)
        setProjectName(loaded.document.meta.name)
        loadedDirection.current = loaded.document.direction
        setEditorialBrief(loaded.document.direction)
        setSource(loaded.source); setSaveStatus('saved'); setLoadMessage('Preparing the 3D workspace')
        registerWrightGraphMaterials(loaded.graph)
        return loaded.graph
      })
    }
    return loadRef.current
  }, [projectId])

  const onSave = useCallback(async (next: SceneGraph, options?: { keepalive?: boolean }) => {
    setSaveStatus('saving')
    try {
      const result = await saveProject(next, {
        brief: { targetBudgetEgp: budget }, direction: editorialBrief, references,
      }, { ...options, graphChanged: true })
      setSaveStatus(result.remote === 'offline' ? 'offline' : 'saved')
      setSaveIssue(result.remote === 'offline' ? 'offline' : null)
    } catch (error) {
      setSaveStatus('error')
      setSaveIssue(error instanceof ProjectApiError && error.status === 409 ? 'conflict' : 'offline')
      throw error
    }
  }, [budget, editorialBrief, references])

  // Once the expensive 3D scene is interactive, quietly warm the secondary surfaces. This is
  // the same balance as Wright's original frontend: small first paint, instant likely-next tabs.
  useEffect(() => {
    if (editorLoading) return
    const warm = () => {
      void import('./sidebar-panels')
      void import('./stage-panels')
    }
    const idleApi = window as unknown as {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (idleApi.requestIdleCallback) {
      const id = idleApi.requestIdleCallback(warm, { timeout: 2500 })
      return () => idleApi.cancelIdleCallback?.(id)
    }
    const id = globalThis.setTimeout(warm, 700)
    return () => globalThis.clearTimeout(id)
  }, [editorLoading])

  useEffect(() => {
    // A blank project needs its measured shell before taste questions are useful. Once rooms
    // exist, the direction study becomes the next natural step in the homeowner journey.
    if (editorLoading || directionChecked.current || scene.zones.length === 0) return
    directionChecked.current = true
    const saved = loadedDirection.current
    setEditorialBrief(saved)
    const forced = new URLSearchParams(window.location.search).get('onboarding') === '1'
    setDirectionOpen(forced || !saved)
    if (saved && !forced) offerTutorial()
  }, [editorLoading, offerTutorial, scene.zones.length])

  useEffect(() => {
    if (editorLoading) return
    // Chat-forward, per the cursor-style vision: every home opens on the Wright conversation rail,
    // not a stale professional CAD panel. Design tools and build tools remain one click away.
    useEditor.getState().setActiveSidebarPanel('wright-ai')
  }, [editorLoading])

  useEffect(() => {
    if (!editorLoading) applyWrightViewerQuality(useViewer.getState())
  }, [editorLoading])

  const finishDirection = useCallback((brief: EditorialBrief, apply: boolean): { error?: string } => {
    if (apply) {
      const living = scene.zones.find((zone) => zone.category === 'living')
      const picks = [...brief.anchorKeys, ...(brief.supportingKeys ?? [])].map((key) => assets.find((asset) => asset.key === key)).filter(Boolean) as WrightAsset[]
      const sofa = picks.find((asset) => asset.category === 'sofa')
      const chair = picks.find((asset) => asset.category === 'armchair')
      const rug = picks.find((asset) => asset.category === 'rug')
      const table = picks.find((asset) => asset.category === 'table')
      const storage = picks.find((asset) => asset.category === 'console' || asset.category === 'shelf')
      const lighting = picks.find((asset) => asset.category === 'floor_lamps' || asset.category === 'lamp')
      if (!living || !sofa || !chair || !rug || !table || !storage || !lighting) return { error: 'This project needs a living room and reviewed geometry for seating, rug, table, storage, and lighting before Wright can apply the direction.' }
      const results = dispatchToolsAsTurn([
        { name: 'set_floor_material', arguments: { zone_waypoint: `region:${living.id}`, material_spec: brief.palette.floor } },
        { name: 'furnish_room', arguments: { region: `region:${living.id}`, groups: [{ template: 'seating_group', assets: { sofa: sofa.key, armchair: chair.key, rug: rug.key, coffee_table: table.key, storage: storage.key, lighting: lighting.key } }] } },
        { name: 'set_lighting', arguments: { preset: brief.vector.light > 0 ? 'soft_daylight' : 'warm_evening' } },
      ], { protectedDecisionApproval: true })
      const failed = results.filter((result) => !result.ok)
      if (failed.length) {
        useScene.temporal.getState().undo()
        return { error: `Nothing was applied: ${failed.map((result) => result.error ?? result.detail ?? result.tool).join('; ')}` }
      }
    }
    localStorage.setItem('wright.pascal.profile', brief.collectionId)
    void saveProject(sceneGraphSnapshot(), { direction: brief }, { graphChanged: apply })
    setEditorialBrief(brief)
    setStage('viewport')
    useEditor.getState().setActiveSidebarPanel('design')
    setDirectionOpen(false)
    offerTutorial()
    return {}
  }, [assets, offerTutorial, scene])

  const requestCapture = useCallback((withAi = false) => {
    if (withAi && !window.confirm('This submits one paid FAL image render. Expected external cost is typically a few cents; allow up to US$0.15 for this experiment run. Continue?')) return
    captureIntent.current = withAi ? 'ai' : 'viewport'
    setStage('renders')
    emitter.emit('camera-controls:generate-thumbnail', { projectId, captureMode: 'viewport' })
  }, [projectId])

  const retrySave = useCallback(async () => {
    setSaveStatus('saving')
    try {
      const result = await saveProject(sceneGraphSnapshot(), { brief: { targetBudgetEgp: budget }, direction: editorialBrief, references })
      setSaveStatus(result.remote === 'offline' ? 'offline' : 'saved')
      setSaveIssue(result.remote === 'offline' ? 'offline' : null)
    } catch (error) {
      setSaveStatus('error')
      setSaveIssue(error instanceof ProjectApiError && error.status === 409 ? 'conflict' : 'offline')
    }
  }, [budget, editorialBrief, references])

  const downloadRecovery = useCallback(() => {
    const projectDocument = currentProject()
    if (!projectDocument) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(projectDocument, null, 2)], { type: 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url; anchor.download = `${projectDocument.meta.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'wright-home'}-recovery.json`; anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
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

  const context = useMemo(() => ({ scene, assets, stage, setStage, references, setReferences: (next: React.SetStateAction<ReferenceCard[]>) => setReferences((current) => {
    const value = typeof next === 'function' ? next(current) : next
    void saveProject(sceneGraphSnapshot(), { references: value })
    return value
  }), renders, setRenders, budget, setBudgetLocal: setBudget, setBudget: (value: React.SetStateAction<number | null>) => setBudget((current) => {
    const next = typeof value === 'function' ? value(current) : value
    void saveProject(sceneGraphSnapshot(), { brief: { targetBudgetEgp: next } })
    return next
  }), requestCapture, openDirectionStudy: () => setDirectionOpen(true), saveStatus, source }), [scene, assets, stage, references, renders, budget, requestCapture, saveStatus, source])

  return (
    <ExperimentContext.Provider value={context}>
      <main className="wright-pascal-shell relative h-dvh w-screen overflow-hidden bg-ground text-ink" data-stage={stage}>
        <Editor
          disablePostFx={WRIGHT_DISABLE_PASCAL_POST_FX}
          layoutVersion="v2"
          projectId={projectId}
          sidebarTabs={SIDEBAR_TABS}
          navbarSlot={<WrightNavbar stage={stage} setStage={setStage} projectName={projectName} source={source} saveStatus={saveStatus} total={billFor(scene).total} activePanel={activeSidebarPanel} onShowTutorial={() => setTutorialOpen(true)} />}
          viewerToolbarLeft={stage === 'viewport' && activeSidebarPanel !== 'wright-ai' ? <ViewerToolbarLeft /> : undefined}
          viewerToolbarRight={stage === 'viewport' && activeSidebarPanel !== 'wright-ai' ? <ViewerToolbarRight /> : undefined}
          stageOverlay={stage === 'viewport' ? undefined : <StageOverlay stage={stage} />}
          onLoad={onLoad}
          onSave={(next, options) => onSave(next as unknown as SceneGraph, options)}
          onSaveStatusChange={(status) => setSaveStatus(status)}
          onLoaderChange={setEditorLoading}
          onThumbnailCapture={onThumbnailCapture}
        />
        <WorkspaceTabs stage={stage} setStage={setStage} activePanel={activeSidebarPanel} />
        {stage !== 'viewport' && (
          <div className="absolute inset-x-0 bottom-0 top-12 z-[80] md:hidden">
            <StageOverlay stage={stage} />
          </div>
        )}
        {editorLoading && <EditorBootScreen message={loadMessage} />}
        {loadError && <ProjectLoadError message={loadError} />}
        {saveIssue && !loadError && <SaveRecoveryBanner issue={saveIssue} onRetry={() => void retrySave()} onDownload={downloadRecovery} onReload={() => { clearLocalProject(); location.reload() }} />}
        {!editorLoading && directionOpen && (
          <ChunkBoundary label="Direction study">
            <Suspense fallback={<PanelSkeleton label="Opening direction study" />}>
              <LazyEditorialOnboarding assets={assets} initialBrief={editorialBrief} onFinish={finishDirection} onClose={() => { setDirectionOpen(false); offerTutorial() }} />
            </Suspense>
          </ChunkBoundary>
        )}
        {!editorLoading && tutorialOpen && !directionOpen && (
          <ChunkBoundary label="Workspace tutorial">
            <Suspense fallback={null}>
              <LazyWorkspaceTutorial
                onClose={() => setTutorialOpen(false)}
                onOpenDesign={() => { setStage('viewport'); useEditor.getState().setActiveSidebarPanel('design') }}
                onOpenWright={() => { setStage('viewport'); useEditor.getState().setActiveSidebarPanel('wright-ai') }}
              />
            </Suspense>
          </ChunkBoundary>
        )}
      </main>
    </ExperimentContext.Provider>
  )
}

function ProjectLoadError({ message }: { message: string }) {
  return <div className="absolute inset-0 z-[150] grid place-items-center bg-ground px-6 text-ink"><div className="w-full max-w-sm text-center"><WrightMark className="mx-auto h-5 w-5 text-brass" /><h1 className="mt-5 text-[18px] font-semibold">Could not open this home</h1><p className="mt-2 text-[13px] leading-5 text-mute">{message}</p><div className="mt-6 flex justify-center gap-2"><a href="/" className="rounded-lg border border-line bg-panel px-4 py-2.5 text-[12px]">Back to your homes</a><button onClick={() => location.reload()} className="rounded-lg bg-ink px-4 py-2.5 text-[12px] font-medium text-white">Try again</button></div></div></div>
}

function SaveRecoveryBanner({ issue, onRetry, onDownload, onReload }: { issue: 'offline' | 'conflict'; onRetry: () => void; onDownload: () => void; onReload: () => void }) {
  return <aside role="alert" className="absolute inset-x-3 top-15 z-[120] mx-auto flex max-w-3xl items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-[11.5px] shadow-lg"><div className="min-w-0 flex-1"><p className="font-medium text-ink">{issue === 'conflict' ? 'This home changed in another session.' : 'Working from this device.'}</p><p className="mt-0.5 truncate text-mute">{issue === 'conflict' ? 'Your version is safe here. Download it before reopening the latest saved version.' : 'Your edits are safe locally and will sync when the connection returns.'}</p></div>{issue === 'conflict' ? <><button onClick={onDownload} className="whitespace-nowrap rounded-md border border-line px-2.5 py-1.5 text-ink-soft hover:bg-inset">Download recovery</button><button onClick={onReload} className="whitespace-nowrap rounded-md bg-ink px-2.5 py-1.5 font-medium text-white">Open latest</button></> : <button onClick={onRetry} className="whitespace-nowrap rounded-md border border-line px-2.5 py-1.5 text-ink-soft hover:bg-inset">Try sync</button>}</aside>
}

type WorkspaceTab = 'viewport' | 'catalog' | 'bill' | 'drawings' | 'renders' | 'build'

const WORKSPACE_TABS: { id: WorkspaceTab; label: string }[] = [
  { id: 'viewport', label: 'Viewport' },
  { id: 'catalog', label: 'Catalog' },
  { id: 'bill', label: 'Bill' },
  { id: 'drawings', label: 'Drawings' },
  { id: 'renders', label: 'Renders' },
  { id: 'build', label: 'Build' },
]

function WorkspaceTabs({ stage, setStage, activePanel }: { stage: Stage; setStage: (stage: Stage) => void; activePanel: string }) {
  const active: WorkspaceTab = stage === 'viewport' && activePanel === 'design' ? 'catalog'
    : WORKSPACE_TABS.some((tab) => tab.id === stage) ? stage as WorkspaceTab
    : 'viewport'
  const select = (tab: WorkspaceTab) => {
    if (tab === 'catalog') {
      setStage('viewport')
      useEditor.getState().setActiveSidebarPanel('design')
      return
    }
    setStage(tab)
    if (tab === 'viewport') useEditor.getState().setActiveSidebarPanel('wright-ai')
  }
  return (
    <nav aria-label="Project workspace" className="wright-workspace-tabs absolute left-[380px] right-0 top-12 z-[70] flex h-9 items-stretch justify-center gap-0.5 border-b border-hairline bg-panel px-3">
      {WORKSPACE_TABS.map((tab) => <button key={tab.id} onClick={() => select(tab.id)} aria-current={active === tab.id ? 'page' : undefined} className={`relative px-3 text-[12.5px] transition-colors ${active === tab.id ? 'text-ink' : 'text-mute hover:text-ink-soft'}`}>{tab.label}{active === tab.id && <span className="absolute inset-x-2.5 -bottom-px h-[2px] rounded-full bg-ink" />}</button>)}
    </nav>
  )
}

function WrightNavbar({ stage, setStage, projectName, source, saveStatus, total, activePanel, onShowTutorial }: { stage: Stage; setStage: (stage: Stage) => void; projectName: string; source: string; saveStatus: string; total: number; activePanel: string; onShowTutorial: () => void }) {
  const [, startTransition] = useTransition()
  const go = (next: Stage) => startTransition(() => setStage(next))
  const openWorkspace = (panel: 'wright-ai' | 'design' | 'build') => startTransition(() => {
    setStage('viewport')
    useEditor.getState().setActiveSidebarPanel(panel)
  })
  const saveLabel = saveStatus === 'saving' ? 'Saving…' : saveStatus === 'error' ? 'Save failed' : saveStatus === 'offline' ? 'Offline' : saveStatus === 'saved' ? 'Saved' : ''
  return (
    <nav className="relative flex h-12 min-w-0 flex-none items-center border-b border-hairline bg-panel px-3 text-ink">
      <a href="/" className="flex min-w-0 flex-none items-center gap-2.5" aria-label="Back to your homes">
        <span className="grid h-7 w-7 flex-none place-items-center text-brass"><WrightMark className="h-4 w-4" /></span>
        <span className="text-[15px] font-semibold tracking-[-0.025em]">Wright</span>
      </a>

      <div className="pointer-events-none absolute left-1/2 hidden min-w-0 -translate-x-1/2 text-center md:block">
        <p className="max-w-72 truncate text-[12px] font-medium text-ink-soft" title={projectName}>{projectName}</p>
      </div>

      <div className="ml-auto flex flex-none items-center gap-1">
        {stage === 'viewport' && (
          <div className="mr-1 hidden items-center rounded-md bg-inset p-0.5 sm:flex" aria-label="Workspace mode">
            <button onClick={() => openWorkspace('wright-ai')} className={`rounded px-2.5 py-1 text-[11.5px] transition-colors ${activePanel === 'wright-ai' ? 'bg-panel text-ink shadow-hairline' : 'text-mute hover:text-ink'}`}>Ask Wright</button>
            <button onClick={() => openWorkspace('design')} className={`rounded px-2.5 py-1 text-[11.5px] transition-colors ${activePanel === 'design' ? 'bg-panel text-ink shadow-hairline' : 'text-mute hover:text-ink'}`}>Edit space</button>
            <button onClick={() => openWorkspace('build')} title="Advanced build tools" className={`rounded px-2.5 py-1 text-[11.5px] transition-colors ${activePanel === 'build' ? 'bg-panel text-ink shadow-hairline' : 'text-mute hover:text-ink'}`}>Advanced</button>
          </div>
        )}
        {!!total && <button onClick={() => go('bill')} title="Open budget" className="hidden rounded-md px-2 py-1 font-data text-[11px] text-ink-soft transition-colors hover:bg-inset hover:text-ink lg:block">EGP {Math.round(total).toLocaleString()}</button>}
        {saveLabel && <span className={`hidden whitespace-nowrap px-1 text-[10.5px] sm:inline ${saveStatus === 'error' ? 'text-destructive' : 'text-mute'}`}>{saveLabel}</span>}
        <button onClick={onShowTutorial} title="Show tutorial" aria-label="Show tutorial" className="rounded-md p-2 text-mute transition-colors hover:bg-inset hover:text-ink"><HelpCircle className="h-3.5 w-3.5" /></button>
        <button onClick={() => { if (window.confirm('Discard this device’s recovery copy and reopen the last saved project?')) { clearLocalProject(); location.reload() } }} title="Reopen saved project" aria-label="Reopen saved project" className="rounded-md p-2 text-mute transition-colors hover:bg-inset hover:text-ink"><RotateCcw className="h-3.5 w-3.5" /></button>
      </div>
    </nav>
  )
}
