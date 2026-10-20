'use client'

import './bootstrap'
import { emitter, useScene, type AnyNode, type AnyNodeId, type SceneMaterialId } from '@pascal-app/core'
import { Viewer, useViewer } from '@pascal-app/viewer'
import { CameraControls, type CameraControlsImpl } from '@react-three/drei'
import type { SceneModel } from '@wright/engine'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Box3, Vector3 } from 'three'
import { registerLibrary, setPlainMaterials } from './materials'
import Capture, { type Capturer } from './Capture'
import E2EProbe from './E2EProbe'
import { assetProgress, assetsPending, useAssets, withArrived, withoutFailed } from './assets'
import { modelToPascal, type NodeTarget, type PascalScene } from './to-pascal'
import Atmosphere, { EVENING_RIG, OVERVIEW_RIG, PHOTO_RIG, ROOM_RIG } from './Atmosphere'
import Mirrors from './Mirrors'
import { applySsgi, quality as deviceQuality, RenderSettings, type Quality } from './quality'

export type CameraView =
  | { kind: 'overview' }
  | { kind: 'room'; roomId: string; cameraId?: string }

export interface StageProps {
  model: SceneModel
  view: CameraView
  onTap?: (target: NodeTarget, nodeId: string) => void
  /** True once the apartment is whole: its shell built and every real model in place. */
  onReady?: (ready: boolean) => void
  /** True as soon as there is an apartment to look at (real models may still be arriving as recipes). */
  onShell?: (shown: boolean) => void
  /** The 3D has started building (its scripts are here): the wait is now for walls and floors. */
  onStart?: () => void
  /** How many real models are in, of how many — for saying so while they arrive. */
  onArriving?: (done: number, total: number) => void
  /**
   * Show the apartment before its real models arrive: each piece stands as its recipe until its
   * model is here, and `onReady` waits for the last of them. Without it the scene is built with
   * its models and `onReady` is Pascal's own (the first build only).
   */
  progressive?: boolean
  /** Pascal node ids to outline as selected. */
  selectedNodeIds?: string[]
  maxFps?: number
  paused?: boolean
  /** Force post-processing on or off; by default it follows the device (see quality.tsx). */
  postFx?: boolean
  /** Frame rooms for comparing two versions: step into the room on narrow frames (taste S4). */
  compare?: boolean
  /** Still-photo preset: stronger GI, 8K soft shadows, the photographer's light (bake / Design Book). */
  photo?: boolean | 'evening'
  /** Receives a function that captures the current frame (or null when unavailable). */
  onCapturer?: (capture: Capturer | null) => void
}

const HERO_ORDER = ['sofa', 'bed', 'dining_table', 'vanity', 'console']

/** The piece a room is about — what the camera must keep in frame on a phone. */
function heroOf(model: SceneModel, roomId: string): [number, number] | null {
  const items = model.items.filter((i) => i.roomId === roomId)
  for (const slot of HERO_ORDER) {
    const hit = items.find((i) => i.slot === slot)
    if (hit) return hit.at
  }
  const fixture = model.fixtures.find((f) => f.roomId === roomId && f.kind === 'kitchen_base')
  return fixture ? fixture.at : null
}

/** Height the room cameras aim at (eye ≈ 1.5–1.6 m): a slight, photographer's downward tilt. */
const LEVEL_AIM = 1.15

/**
 * Lens and near clip. Room views clip anything within 0.45 m of the lens, as architectural
 * visualisation does: a curtain or door frame beside the camera would otherwise fill the frame.
 */
function setLens(camera: unknown, fov: number, near = 0.1) {
  const cam = camera as { isPerspectiveCamera?: boolean; fov: number; near: number; updateProjectionMatrix: () => void }
  if (!cam.isPerspectiveCamera || (cam.fov === fov && cam.near === near)) return
  cam.fov = fov
  cam.near = near
  cam.updateProjectionMatrix()
}

const toWorld = ([x, y, z]: [number, number, number]): [number, number, number] => [x, z, -y]

/**
 * Apply a new graph to the live store: a full load when the plan changes, otherwise a node-level
 * diff (create / update / delete) so swaps don't rebuild the whole apartment.
 */
function applyGraph(next: PascalScene, prev: PascalScene | null) {
  registerLibrary(next.library)
  const store = useScene.getState()
  const { graph } = next
  if (!prev || prev.levelId !== next.levelId) {
    store.setScene(graph.nodes, graph.rootNodeIds, { materials: graph.materials, collections: {} })
    return true
  }
  for (const [id, m] of Object.entries(graph.materials ?? {})) {
    if (!store.materials[id as SceneMaterialId]) store.addSceneMaterial(m)
  }
  const before = prev.graph.nodes as Record<string, AnyNode>
  const after = graph.nodes as Record<string, AnyNode>
  const create: { node: AnyNode; parentId?: AnyNodeId }[] = []
  const update: { id: AnyNodeId; data: Partial<AnyNode> }[] = []
  const remove: AnyNodeId[] = []
  for (const [id, node] of Object.entries(after)) {
    const old = before[id]
    if (!old) create.push({ node, parentId: node.parentId as AnyNodeId })
    else if (JSON.stringify(old) !== JSON.stringify(node)) update.push({ id: id as AnyNodeId, data: node })
  }
  for (const id of Object.keys(before)) if (!after[id]) remove.push(id as AnyNodeId)
  if (remove.length) store.deleteNodes(remove)
  if (create.length) store.createNodes(create)
  if (update.length) store.updateNodes(update)
  return false
}

/**
 * Warm interior light where the design puts it (the services layer's ceiling points and pendants,
 * plus table lamps): only the room in view, at most six lights and no shadows, so phones keep up.
 */
function RoomLights({ model, roomId, photo = false }: { model: SceneModel; roomId: string; photo?: boolean | 'evening' }) {
  // A still can afford every light the design has, a little stronger (the lamps are on).
  const lights = model.lights.filter((l) => l.roomId === roomId).slice(0, photo ? 12 : 6)
  // Evening: the lamps carry the room.
  const k = photo === 'evening' ? 7 : photo ? 1.5 : 1
  return (
    <>
      {lights.map((l, i) => (
        <pointLight key={`${roomId}-${i}`} position={toWorld([l.at[0], l.at[1], l.height])} color={l.kind === 'lamp' ? '#ffc98a' : '#ffe0b8'}
          intensity={(l.kind === 'lamp' ? 0.9 : l.kind === 'pendant' ? 2.2 : 1.8) * k} distance={photo === 'evening' ? 9 : 7} decay={2} castShadow={false} />
      ))}
    </>
  )
}

export default function Stage({ model, view, onTap, onReady, onShell, onStart, onArriving, progressive = false, selectedNodeIds, maxFps = 45, paused = false, postFx, compare = false, onCapturer, photo = false }: StageProps) {
  // A still sets its GI before Pascal builds the pipeline (it reads the params once).
  useState(() => { if (photo) applySsgi('high', true) })
  const overview = view.kind === 'overview'
  const [e2e] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('e2e'))
  // Measurement only (`?e2e=1&knobs=nofx,noitems,nodecor,notex,noshadow`): leave a part of the scene out to
  // see what it costs to build (e2e/perf.mjs --knobs). Never set in the product.
  const [knobs] = useState(() => new Set(e2e ? (new URLSearchParams(window.location.search).get('knobs') ?? '').split(',').filter(Boolean) : []))
  useState(() => { setPlainMaterials(knobs.has('notex')) })
  // Real models arrive in the background; until each is here (or if it fails) its piece stands as
  // its recipe, so there is an apartment to look at long before the last download (assets.ts).
  const [built, setBuilt] = useState(false)
  const [stood, setStood] = useState(false) // the shell has been on screen at least once
  const arrivals = useAssets(model, built)
  // Models the browser already held land within moments and go into the first build; any that
  // land later wait for the shell to stand (assets.ts).
  const [mounted] = useState(() => (typeof performance === 'undefined' ? 0 : performance.now()))
  const cutoff = stood ? Infinity : mounted + 1500
  const onBuilt = useCallback((b: boolean) => { setBuilt(b); if (b) setStood(true) }, [])
  const [quality, setQuality] = useState<Quality>('low')
  const [known, setKnown] = useState(false)
  useEffect(() => {
    let live = true
    void deviceQuality().then((q) => { if (!live) return; applySsgi(q, !!photo); setQuality(q); setKnown(true) })
    return () => { live = false }
  }, [photo])
  // Software rendering parses every model on the CPU: styling pieces (lamps, plants, sanitaryware)
  // stay their light recipes there; real furniture keeps its real models, except when comparing
  // two versions round after round (taste S4), where every round would load new ones.
  const light = known && quality === 'low'
  const pascal = useMemo(() => {
    void arrivals
    const whole = progressive ? withArrived(model, cutoff) : withoutFailed(model)
    // Styling waits for the shell (measured: 0.45 s of its build); what is seen through the windows doesn't.
    const dressed = progressive && !stood ? { ...whole, decor: whole.decor.filter((d) => d.roomId === 'outside') } : whole
    const m = knobs.size ? { ...dressed, items: knobs.has('noitems') ? [] : dressed.items, decor: knobs.has('nodecor') ? [] : dressed.decor } : dressed
    if (!light) return modelToPascal(m, { overview })
    return modelToPascal({
      ...m,
      items: compare ? m.items.map((i) => (i.asset ? { ...i, asset: null } : i)) : m.items,
      decor: m.decor.map((d) => (d.asset ? { ...d, asset: undefined } : d)),
    }, { overview })
  }, [model, arrivals, cutoff, progressive, overview, light, compare, knobs, stood])
  const complete = useMemo(() => { void arrivals; return !progressive || (stood && !assetsPending(model, cutoff)) }, [model, arrivals, cutoff, progressive, stood])
  const wasComplete = useRef(complete)
  const applied = useRef<PascalScene | null>(null)
  const [controls, setControls] = useState<CameraControlsImpl | null>(null)
  const [aspectKey, setAspectKey] = useState(0)
  const [readyKey, setReadyKey] = useState(0)
  const [frameKey, setFrameKey] = useState(0)
  const fx = knobs.has('nofx') ? false : postFx ?? quality !== 'low'

  useEffect(() => {
    // Never wait for the device check before building: it asks the GPU for an adapter while the
    // viewer is creating its device, and holding the scene for it cost ~35 s on a real GPU.
    const full = applyGraph(pascal, applied.current)
    applied.current = pascal
    if (full) { setReadyKey((k) => k + 1); setFrameKey((k) => k + 1) }
    // The last real models have just gone in: have Pascal settle again before the scene is called whole.
    else if (complete && !wasComplete.current) setReadyKey((k) => k + 1)
    wasComplete.current = complete
  }, [pascal, complete])

  useEffect(() => { onStart?.() }, [onStart])
  const progress = useMemo(() => { void arrivals; return assetProgress(model) }, [model, arrivals])
  useEffect(() => { onArriving?.(progress.done, progress.total) }, [progress.done, progress.total, onArriving])

  // Shown: Pascal has built what it was given. Whole: that, and nothing is still on its way — said
  // a moment late, so the settle requested just above gets to take it back first.
  useEffect(() => { onShell?.(built) }, [built, onShell])
  useEffect(() => {
    if (!progressive) { onReady?.(built); return }
    if (!(built && complete)) { onReady?.(false); return }
    const t = setTimeout(() => onReady?.(true), 60)
    return () => clearTimeout(t)
  }, [built, complete, readyKey, onReady, progressive])

  useEffect(() => {
    const v = useViewer.getState()
    v.setShading('rendered')
    v.setTextures(true)
    v.setEdges('off')
    v.setSceneTheme('studio')
    v.setShowGrid(false)
    v.setShowZones(false)
    v.setWallMode('up')
  }, [knobs])

  // Shadows are on from the first frame: turning them on once the shell stood saved 0.3 s to the first
  // sight of it and cost 1–2 s to the whole (measured) — every material is built again to receive them.
  useEffect(() => { useViewer.getState().setShadows(!knobs.has('noshadow')) }, [knobs])

  // The dollhouse reads as an architect's model with fine linework; room views stay photographic.
  useEffect(() => {
    const v = useViewer.getState()
    v.setEdges(overview ? 'soft' : 'off')
    v.setInkOpacity(overview ? 0.35 : null)
  }, [overview])

  useEffect(() => {
    useViewer.getState().setExternalSelectedIds((selectedNodeIds ?? []) as never)
  }, [selectedNodeIds])

  // Taps → Wright targets.
  const onTapRef = useRef(onTap)
  useEffect(() => { onTapRef.current = onTap }, [onTap])
  useEffect(() => {
    // R3F delivers a pointer event to every object along the ray, nearest first: act on the
    // first Wright target per native event and ignore the rest.
    let lastNative: unknown = null
    const handler = (payload: { node: { id: string }; nativeEvent?: { nativeEvent?: unknown }; stopPropagation?: () => void }) => {
      const target = applied.current?.targets.get(payload.node.id)
      if (!target) return
      const native = payload.nativeEvent?.nativeEvent ?? payload.nativeEvent
      if (native && native === lastNative) return
      lastNative = native
      payload.stopPropagation?.()
      onTapRef.current?.(target, payload.node.id)
    }
    emitter.on('node:click' as never, handler as never)
    return () => emitter.off('node:click' as never, handler as never)
  }, [])

  // Camera states: a clamped dollhouse orbit, or a room's authored pose.
  const roomKey = view.kind === 'room' ? `${view.roomId}:${view.cameraId ?? ''}` : 'overview'
  useEffect(() => {
    const onResize = () => setAspectKey((k) => k + 1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const bounds = useMemo(() => {
    const xs = model.zones.flatMap((z) => z.polygon.map((p) => p[0]))
    const ys = model.zones.flatMap((z) => z.polygon.map((p) => p[1]))
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    return { x0, x1, y0, y1, span: Math.max(x1 - x0, y1 - y0) }
  }, [model])

  useEffect(() => {
    const c = controls
    if (!c) return
    const { x0, x1, y0, y1 } = bounds
    if (view.kind === 'overview') {
      setLens(c.camera, 50)
      // Turn the apartment so its long side runs along the screen's long side, fit it with room
      // for the bottom controls, then tilt into a dollhouse view.
      const portrait = ((c.camera as { aspect?: number }).aspect ?? 1) < 1
      const azimuth = (portrait === x1 - x0 >= y1 - y0 ? Math.PI / 2 : 0) + Math.PI / 10
      const box = new Box3(new Vector3(x0, 0, -y1), new Vector3(x1, 1.2, -y0))
      void c.fitToBox(box, false, { paddingTop: 1.2, paddingBottom: 3.2, paddingLeft: 0.8, paddingRight: 0.8 })
        .then(() => c.rotateTo(azimuth, 0.62, true))
      return
    }
    const cam = model.cameras.find((k) => k.roomId === view.roomId && (!view.cameraId || k.id === view.cameraId))
    if (!cam) return
    const portrait = ((c.camera as { aspect?: number }).aspect ?? 1) < 1
    // Architectural-photography lens: hold a ~68° horizontal view so wide screens don't stretch
    // furniture at the frame edges (what makes interiors read as a game), capped at 55° vertical
    // so squarer canvases still take in the room.
    const aspect = (c.camera as { aspect?: number }).aspect ?? 1
    setLens(c.camera, portrait ? 70 : Math.min(55, Math.max(40, (2 * Math.atan(Math.tan((34 * Math.PI) / 180) / aspect) * 180) / Math.PI)), 0.45)
    // In portrait the frame is narrow: aim at the room's hero piece so it is always in view.
    // Aim nearly level (as an architectural photographer would): tilting down converges the
    // verticals and makes 2.9 m rooms read as low.
    const hero = portrait ? heroOf(model, view.roomId) : null
    // A tall portrait frame shows a lot of ceiling at eye level: aim a little lower there.
    const target: [number, number, number] = hero ? [hero[0], hero[1], LEVEL_AIM - 0.25] : [cam.target[0], cam.target[1], LEVEL_AIM]
    // Comparing two versions in a small portrait frame, the authored corner is mostly curtain
    // and bulkhead: step ~0.9 m into the room toward the hero so they fall behind the lens.
    let eye = cam.eye
    if (hero && compare) {
      const [dx, dy] = [target[0] - eye[0], target[1] - eye[1]]
      const d = Math.hypot(dx, dy)
      const step = Math.min(0.9, d * 0.3)
      if (d > 0) eye = [eye[0] + (dx / d) * step, eye[1] + (dy / d) * step, eye[2]]
    }
    void c.setLookAt(...toWorld(eye), ...toWorld(target), true)
    // Only re-frame when the requested view changes, not on every design edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomKey, model.planId, controls, aspectKey, frameKey, compare])

  return (
    <div className="absolute inset-0 touch-none">
      <Viewer
        selectionManager="custom"
        renderContext="viewer"
        disablePostFx={!fx}
        maxFps={maxFps}
        renderPaused={paused}
        sceneReadyKey={readyKey}
        onSceneReadyChange={onBuilt}
        defaultRender={{ shading: 'rendered', textures: true }}
      >
        <CameraControls
          ref={setControls}
          makeDefault
          dollySpeed={0.6}
          truckSpeed={0}
          smoothTime={0.4}
          minPolarAngle={overview ? 0.12 : 0.3}
          maxPolarAngle={overview ? 1.05 : 1.65}
          minDistance={overview ? bounds.span * 0.35 : 0.3}
          maxDistance={overview ? bounds.span * 2.2 : 8}
          // A tap is not a drag: only flag dragging once the camera actually moves under the
          // pointer, otherwise Pascal suppresses the tap that follows pointer-down.
          onControl={() => { if (!useViewer.getState().cameraDragging) useViewer.getState().setCameraDragging(true) }}
          onEnd={() => setTimeout(() => useViewer.getState().setCameraDragging(false), 0)}
        />
        <Atmosphere rig={overview ? OVERVIEW_RIG : photo === 'evening' ? EVENING_RIG : photo ? PHOTO_RIG : ROOM_RIG} />
        <RenderSettings quality={quality} photo={!!photo} />
        {view.kind === 'room' && <RoomLights model={model} roomId={view.roomId} photo={photo} />}
        {view.kind === 'room' && quality !== 'low' && <Mirrors model={model} roomId={view.roomId} scale={quality === 'high' ? 0.6 : 0.35} />}
        {e2e && <E2EProbe model={model} />}
        {onCapturer && <Capture onReady={onCapturer} />}
      </Viewer>
    </div>
  )
}
