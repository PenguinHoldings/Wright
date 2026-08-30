/**
 * The Scene store — Wright's single source of truth (Stage 3).
 *
 * Mutations here are deterministic and primitive; higher-level tool dispatch lives in
 * mutators.ts. The scene persists to localStorage (no backend persistence — main.tex /
 * CLAUDE.md: localStorage only). The Resolver and Render read snapshots of this state.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Scene, Material, ItemNode, OpeningNode, AnnotationNode, LightingPreset, Vec2, BoundProduct } from './types'
// The starting apartment is the demo flat (Unit 402): every room a rectangle, an 11 m open
// north elevation, and a CLOSED kitchen — which is how core-and-shell units are actually
// handed over, so opening it up is a real first move rather than a contrived one.
// TEMPLATE_SCENE (the older Hyde Park plan) is kept as the test fixture: the suite pins
// waypoint and placement behaviour against its geometry, and repointing those at a plan
// that will keep changing for demo reasons would make the tests fragile for no gain.
import { WALL_MAT, GARDEN_WALL_MAT, FLOOR_MAT, WALL_HEIGHT } from './build-rooms'
import { isOutdoorZone, DEFAULT_GARDEN_FLOOR } from './outdoor'
import { DEMO_SCENE } from './demo-template'

interface SceneState {
  scene: Scene
  setScene: (scene: Scene) => void
  resetToTemplate: () => void
  /** Back to the user's own plan, unfurnished — see the implementation. */
  resetToShell: () => void
  setName: (name: string) => void

  setWallMaterial: (wallId: string, material: Material) => void
  setZoneFloor: (zoneId: string, material: Material) => void
  /** Change a zone's room type (e.g. to 'garden', which renders it open-air). */
  setZoneCategory: (zoneId: string, category: string) => void
  /** Bind (or clear, with undefined) a real product to every surface using a material — the
   *  Bill groups finishes by material name, so binding applies to the whole line (B.3). */
  bindFinishProduct: (surfaces: 'walls' | 'floors', materialName: string, product: BoundProduct | undefined) => void
  addItem: (item: ItemNode) => void
  moveItem: (itemId: string, position: Vec2, rotation?: number) => void
  rotateItem: (itemId: string, deltaDegrees: number) => void
  updateItem: (itemId: string, patch: Partial<ItemNode>) => void
  removeItem: (itemId: string) => void
  removeItems: (itemIds: string[]) => void
  addOpening: (opening: OpeningNode) => void
  updateOpening: (openingId: string, patch: Partial<OpeningNode>) => void
  removeOpening: (openingId: string) => void
  addAnnotation: (annotation: AnnotationNode) => void
  removeAnnotation: (annotationId: string) => void
  setLighting: (preset: LightingPreset) => void
  setLightingIntensity: (level: number) => void
  setTimeOfDay: (hour: number | undefined) => void
}

const clone = (scene: Scene): Scene => JSON.parse(JSON.stringify(scene))

export const useScene = create<SceneState>()(
  persist(
    (set) => ({
      scene: clone(DEMO_SCENE),

      setScene: (scene) => set({ scene }),
      resetToTemplate: () => set({ scene: clone(DEMO_SCENE) }),

      /**
       * Back to the floor the user started with: their own plan, unfurnished.
       *
       * Reset used to swap in DEMO_SCENE, so resetting someone's flat replaced it with the
       * example apartment from the demo — losing the plan they drew, which is the one thing a
       * reset must not touch. This keeps the geometry (walls, zones, doors, windows) exactly
       * as drawn and clears everything placed on it, restoring the same finishes and lighting
       * `buildScene` lays down for a new plan.
       */
      resetToShell: () =>
        set((s) => ({
          scene: {
            ...s.scene,
            items: [],
            annotations: [],
            lighting: 'soft_diffuse',
            lightingIntensity: undefined,
            timeOfDay: undefined,
            walls: s.scene.walls.map((w) => ({
              ...w,
              material: { ...(w.height < WALL_HEIGHT ? GARDEN_WALL_MAT : WALL_MAT) },
            })),
            zones: s.scene.zones.map((z) => ({
              ...z,
              floorMaterial: { ...(isOutdoorZone({ category: z.category }) ? DEFAULT_GARDEN_FLOOR : FLOOR_MAT) },
            })),
          },
        })),
      setName: (name) => set((s) => ({ scene: { ...s.scene, name } })),

      setWallMaterial: (wallId, material) =>
        set((s) => ({
          scene: {
            ...s.scene,
            walls: s.scene.walls.map((w) => (w.id === wallId ? { ...w, material } : w)),
          },
        })),

      setZoneFloor: (zoneId, material) =>
        set((s) => ({
          scene: {
            ...s.scene,
            zones: s.scene.zones.map((z) => (z.id === zoneId ? { ...z, floorMaterial: material } : z)),
          },
        })),

      setZoneCategory: (zoneId, category) =>
        set((s) => ({
          scene: {
            ...s.scene,
            zones: s.scene.zones.map((z) => (z.id === zoneId ? { ...z, category } : z)),
          },
        })),

      bindFinishProduct: (surfaces, materialName, product) =>
        set((s) => surfaces === 'walls'
          ? {
              scene: {
                ...s.scene,
                walls: s.scene.walls.map((w) =>
                  w.material.name === materialName ? { ...w, material: { ...w.material, product } } : w),
              },
            }
          : {
              scene: {
                ...s.scene,
                zones: s.scene.zones.map((z) =>
                  z.floorMaterial.name === materialName ? { ...z, floorMaterial: { ...z.floorMaterial, product } } : z),
              },
            }),

      addItem: (item) =>
        set((s) => ({ scene: { ...s.scene, items: [...s.scene.items, item] } })),

      moveItem: (itemId, position, rotation) =>
        set((s) => ({
          scene: {
            ...s.scene,
            items: s.scene.items.map((it) =>
              it.id === itemId ? { ...it, position, rotation: rotation ?? it.rotation } : it,
            ),
          },
        })),

      rotateItem: (itemId, deltaDegrees) =>
        set((s) => ({
          scene: {
            ...s.scene,
            items: s.scene.items.map((it) =>
              it.id === itemId ? { ...it, rotation: ((it.rotation + deltaDegrees) % 360 + 360) % 360 } : it,
            ),
          },
        })),

      updateItem: (itemId, patch) =>
        set((s) => ({
          scene: {
            ...s.scene,
            items: s.scene.items.map((it) => (it.id === itemId ? { ...it, ...patch, id: it.id, type: 'item' } : it)),
          },
        })),

      removeItem: (itemId) =>
        set((s) => ({ scene: { ...s.scene, items: s.scene.items.filter((it) => it.id !== itemId) } })),

      removeItems: (itemIds) =>
        set((s) => {
          const drop = new Set(itemIds)
          return { scene: { ...s.scene, items: s.scene.items.filter((it) => !drop.has(it.id)) } }
        }),

      addOpening: (opening) =>
        set((s) => ({ scene: { ...s.scene, openings: [...s.scene.openings, opening] } })),

      updateOpening: (openingId, patch) =>
        set((s) => ({
          scene: {
            ...s.scene,
            openings: s.scene.openings.map((o) =>
              o.id === openingId ? { ...o, ...patch, id: o.id, type: patch.type ?? o.type } : o,
            ),
          },
        })),

      removeOpening: (openingId) =>
        set((s) => ({ scene: { ...s.scene, openings: s.scene.openings.filter((o) => o.id !== openingId) } })),

      addAnnotation: (annotation) =>
        set((s) => ({ scene: { ...s.scene, annotations: [...(s.scene.annotations ?? []), annotation] } })),

      removeAnnotation: (annotationId) =>
        set((s) => ({ scene: { ...s.scene, annotations: (s.scene.annotations ?? []).filter((n) => n.id !== annotationId) } })),

      // A named preset and an explicit time-of-day are mutually exclusive moods (time-of-day
      // overrides the preset in the renderer). Choosing a preset clears any time-of-day so the
      // last thing the user set is the one that shows — otherwise a stale hour silently wins.
      setLighting: (preset) => set((s) => ({ scene: { ...s.scene, lighting: preset, timeOfDay: undefined } })),

      setLightingIntensity: (level) =>
        set((s) => ({ scene: { ...s.scene, lightingIntensity: Math.max(0, Math.min(1, level)) } })),

      setTimeOfDay: (hour) =>
        set((s) => ({ scene: { ...s.scene, timeOfDay: hour == null ? undefined : ((hour % 24) + 24) % 24 } })),
    }),
    {
      name: 'wright.scene',
      // v1 = the starting plan became the demo flat (Unit 402). Changing the store's default
      // is not enough on its own: persist rehydrates whatever is in localStorage, so any
      // browser that has ever opened Wright keeps the old Hyde Park plan forever and the
      // scripted demo silently runs against the wrong apartment.
      //
      // Migrating means dropping an unversioned scene rather than translating it. That is
      // the right call while the only persisted scenes are demo state — and it is why this
      // is a version bump and not a silent overwrite: bumping again later will need a real
      // migration if anyone's work is worth keeping.
      version: 1,
      migrate: (persisted, from) => {
        if (from < 1) return { scene: clone(DEMO_SCENE) }
        return persisted as { scene: Scene }
      },
    },
  ),
)
