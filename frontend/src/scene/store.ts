/**
 * The Scene store — Wright's single source of truth (Stage 3).
 *
 * Mutations here are deterministic and primitive; higher-level tool dispatch lives in
 * mutators.ts. The scene persists to localStorage (no backend persistence — main.tex /
 * CLAUDE.md: localStorage only). The Resolver and Render read snapshots of this state.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Scene, Material, ItemNode, AnnotationNode, LightingPreset, Vec2 } from './types'
import { TEMPLATE_SCENE } from './template'

interface SceneState {
  scene: Scene
  setScene: (scene: Scene) => void
  resetToTemplate: () => void
  setName: (name: string) => void

  setWallMaterial: (wallId: string, material: Material) => void
  setZoneFloor: (zoneId: string, material: Material) => void
  addItem: (item: ItemNode) => void
  moveItem: (itemId: string, position: Vec2, rotation?: number) => void
  rotateItem: (itemId: string, deltaDegrees: number) => void
  updateItem: (itemId: string, patch: Partial<ItemNode>) => void
  removeItem: (itemId: string) => void
  removeItems: (itemIds: string[]) => void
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
      scene: clone(TEMPLATE_SCENE),

      setScene: (scene) => set({ scene }),
      resetToTemplate: () => set({ scene: clone(TEMPLATE_SCENE) }),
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
    { name: 'wright.scene' },
  ),
)
