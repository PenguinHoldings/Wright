'use client'

/**
 * The phone's light 3D (branch `app`): one room at a time, drawn with plain three.js — no editor
 * engine, no node materials, no post-processing — and only redrawn when something changes. Same
 * props as the full studio's Stage, so the configurator can use either.
 */
import type { SceneModel } from '@wright/engine'
import { useEffect, useLayoutEffect, useRef } from 'react'
import {
  Color, DirectionalLight, Group, HemisphereLight, NeutralToneMapping, PerspectiveCamera, PMREMGenerator, PointLight, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type Object3D,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { Capturer } from '../Capture'
import { heroOf, LEVEL_AIM, roomFov, toWorld, type CameraView } from '../framing'
import type { NodeTarget } from '../to-pascal'
import { buildLite, type AssetJob, type LiteScene } from './build'
import { liteMaterials, type LiteMaterials } from './materials'

export interface LiteStageProps {
  model: SceneModel
  view: CameraView
  onTap?: (target: NodeTarget, nodeId: string) => void
  onReady?: (ready: boolean) => void
  onShell?: (shown: boolean) => void
  onStart?: () => void
  onArriving?: (done: number, total: number) => void
  onCapturer?: (capture: Capturer | null) => void
  /** Plan-style labels pinned to points in the room (plan x, y, height z), kept in place as the camera moves. */
  callouts?: Callout[]
  onCallout?: (id: string) => void
}

export interface Callout { id: string; text: string; at: [number, number, number] }

interface Runtime {
  renderer: WebGLRenderer
  scene: Scene
  camera: PerspectiveCamera
  controls: OrbitControls
  mats: LiteMaterials
  lights: Group
  built: LiteScene | null
  draw: () => void
}

const NONE: Callout[] = []
const DRACO ='https://www.gstatic.com/draco/versioned/decoders/1.5.7/'
// Each product's model is fetched and parsed once per visit, then copied into place.
const models = new Map<string, Promise<Object3D>>()
let gltf: GLTFLoader | null = null
function loadModel(url: string): Promise<Object3D> {
  if (!gltf) {
    const draco = new DRACOLoader().setDecoderPath(DRACO)
    gltf = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder)
  }
  let p = models.get(url)
  if (!p) {
    p = gltf.loadAsync(url).then((g) => g.scene)
    models.set(url, p)
    p.catch(() => models.delete(url))
  }
  return p
}

export default function LiteStage({ model, view, onTap, onReady, onShell, onStart, onArriving, onCapturer, callouts = NONE, onCallout }: LiteStageProps) {
  const host = useRef<HTMLDivElement>(null)
  const labels = useRef(new Map<string, HTMLElement>())
  const pinned = useRef<Callout[]>(callouts)
  const rt = useRef<Runtime | null>(null)
  const callbacks = useRef({ onTap, onReady, onShell, onStart, onArriving })
  useLayoutEffect(() => { callbacks.current = { onTap, onReady, onShell, onStart, onArriving } })
  // New or moved labels: place them on the next frame.
  useLayoutEffect(() => { pinned.current = callouts; rt.current?.draw() }, [callouts])
  const roomId = view.kind === 'room' ? view.roomId : null

  // The renderer, camera and controls: made once.
  useEffect(() => {
    const el = host.current!
    const renderer = new WebGLRenderer({ antialias: window.devicePixelRatio < 2, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = SRGBColorSpace
    renderer.toneMapping = NeutralToneMapping
    renderer.toneMappingExposure = 1.05
    el.appendChild(renderer.domElement)
    renderer.domElement.style.touchAction = 'none'

    const scene = new Scene()
    scene.background = new Color('#ebe7e0')
    const pmrem = new PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environmentIntensity = 0.55
    pmrem.dispose()
    scene.add(new HemisphereLight('#fff7ec', '#b8a993', 0.9))
    const sun = new DirectionalLight('#fff1dc', 1.6)
    sun.position.set(6, 12, 4)
    scene.add(sun)
    const lights = new Group()
    scene.add(lights)

    const camera = new PerspectiveCamera(60, 1, 0.45, 200)
    const controls = new OrbitControls(camera, renderer.domElement)
    Object.assign(controls, { enableDamping: true, dampingFactor: 0.12, enablePan: false, rotateSpeed: 0.55, zoomSpeed: 0.6, minPolarAngle: 0.3, maxPolarAngle: 1.65, minDistance: 0.3, maxDistance: 8 })

    // Draw only when something changed; keep drawing while the camera is still easing.
    let frame = 0
    const draw = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const moving = controls.update()
        renderer.render(scene, camera)
        place()
        if (moving) draw()
      })
    }
    controls.addEventListener('change', draw)

    // Each label follows its point on screen; one behind the camera or off the frame is hidden.
    const point = new Vector3()
    const place = () => {
      const { clientWidth: w, clientHeight: h } = el
      for (const c of pinned.current) {
        const label = labels.current.get(c.id)
        if (!label) continue
        point.set(...toWorld(c.at)).project(camera)
        const x = ((point.x + 1) / 2) * w, y = ((1 - point.y) / 2) * h
        const shown = point.z < 1 && x > 8 && x < w - 40 && y > 60 && y < h - 8
        // Near the right edge the label reads to the left of its dot, so it is never cut off.
        const flip = x > w * 0.55
        label.style.flexDirection = flip ? 'row-reverse' : 'row'
        label.style.transform = `translate(${Math.round(flip ? x + 5 - label.offsetWidth : x - 5)}px, ${Math.round(y - 5)}px)`
        label.style.opacity = shown ? '1' : '0'
        label.style.pointerEvents = shown ? 'auto' : 'none'
      }
    }

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el
      if (!w || !h) return
      renderer.setSize(w, h, false)
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      draw()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()

    // A tap (not a drag) picks the piece under the finger.
    const raycaster = new Raycaster()
    let down: { x: number; y: number; t: number } | null = null
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY, t: performance.now() } }
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8 || performance.now() - down.t > 500) return
      const r = renderer.domElement.getBoundingClientRect()
      raycaster.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera)
      for (const hit of raycaster.intersectObjects(rt.current?.built?.group.children ?? [], true)) {
        let o: Object3D | null = hit.object
        while (o && !o.userData.target) o = o.parent
        if (o) { callbacks.current.onTap?.(o.userData.target as NodeTarget, (o.userData.nodeId as string) ?? ''); return }
      }
    }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)

    const mats = liteMaterials(draw)
    rt.current = { renderer, scene, camera, controls, mats, lights, built: null, draw }

    // The share picture: this very frame, as the visitor sees it (portrait on a phone).
    onCapturer?.(() => new Promise<Blob>((resolve, reject) => {
      renderer.render(scene, camera)
      renderer.domElement.toBlob((b) => (b ? resolve(b) : reject(new Error('Capture is not available on this device.'))), 'image/webp', 0.9)
    }))

    return () => {
      onCapturer?.(null)
      cancelAnimationFrame(frame)
      observer.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onDown)
      renderer.domElement.removeEventListener('pointerup', onUp)
      controls.dispose()
      rt.current?.built?.dispose()
      mats.dispose()
      scene.environment?.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      rt.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The room: rebuilt when the design or the room in view changes (materials and models are kept).
  useEffect(() => {
    const r = rt.current
    if (!r) return
    let live = true
    const first = !r.built
    if (first) callbacks.current.onStart?.()
    r.built?.dispose()
    if (r.built) r.scene.remove(r.built.group)
    const built = buildLite(model, r.mats, roomId)
    r.built = built
    r.scene.add(built.group)

    // Warm light where the design puts it: the room in view, at most six, no shadows.
    r.lights.clear()
    for (const l of model.lights.filter((x) => x.roomId === roomId).slice(0, 6)) {
      const p = new PointLight(l.kind === 'lamp' ? '#ffc98a' : '#ffe0b8', l.kind === 'lamp' ? 0.9 : l.kind === 'pendant' ? 2.2 : 1.8, 7, 2)
      p.position.set(...toWorld([l.at[0], l.at[1], l.height]))
      r.lights.add(p)
    }
    r.draw()
    requestAnimationFrame(() => { if (live) callbacks.current.onShell?.(true) })

    // The products' own models replace their recipes as they arrive.
    const jobs = built.assets
    let done = 0
    callbacks.current.onArriving?.(0, jobs.length)
    if (!jobs.length) callbacks.current.onReady?.(true)
    else callbacks.current.onReady?.(false)
    const arrive = (job: AssetJob, source: Object3D | null) => {
      if (!live) return
      if (source) {
        const o = source.clone(true)
        o.position.set(...job.position)
        o.rotation.y = job.rotationY
        o.scale.set(...job.scale)
        if (job.target) { o.userData.target = job.target; o.userData.nodeId = job.nodeId }
        if (job.standIn) built.group.remove(job.standIn)
        built.group.add(o)
      }
      done++
      callbacks.current.onArriving?.(done, jobs.length)
      if (done === jobs.length) callbacks.current.onReady?.(true)
      r.draw()
    }
    for (const job of jobs) {
      loadModel(job.url)
        .catch((e) => (job.fallback ? loadModel(job.fallback) : Promise.reject(e)))
        .then((s) => arrive(job, s), () => arrive(job, null))
    }
    return () => { live = false }
  }, [model, roomId])

  // The camera: a room's authored pose, aimed at its main piece on a portrait phone.
  const roomKey = view.kind === 'room' ? `${view.roomId}:${view.cameraId ?? ''}` : 'overview'
  useEffect(() => {
    const r = rt.current
    if (!r || view.kind !== 'room') return
    const cam = model.cameras.find((k) => k.roomId === view.roomId && (!view.cameraId || k.id === view.cameraId))
    if (!cam) return
    const aspect = r.camera.aspect
    r.camera.fov = roomFov(aspect)
    r.camera.updateProjectionMatrix()
    const hero = aspect < 1 ? heroOf(model, view.roomId) : null
    const target: [number, number, number] = hero ? [hero[0], hero[1], LEVEL_AIM - 0.25] : [cam.target[0], cam.target[1], LEVEL_AIM]
    r.camera.position.set(...toWorld(cam.eye))
    r.controls.target.set(...toWorld(target))
    r.controls.update()
    r.draw()
    // Only re-frame when the requested view changes, not on every design edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomKey, model.planId])

  return (
    <div className="absolute inset-0">
      <div ref={host} className="absolute inset-0 touch-none" />
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {callouts.map((c) => (
          <button key={c.id} data-testid={`callout-${c.id}`} onClick={() => onCallout?.(c.id)}
            ref={(e) => { if (e) labels.current.set(c.id, e); else labels.current.delete(c.id) }}
            className="absolute left-0 top-0 flex items-center gap-1.5 opacity-0 transition-opacity duration-300">
            <span className="h-2.5 w-2.5 flex-none rounded-full bg-brass-light shadow-[0_0_0_3px_rgba(250,248,244,0.9)]" />
            <span className="plan-label whitespace-nowrap rounded-[5px] bg-ground/90 px-2 py-1 text-[10.5px] text-ink">{c.text}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
