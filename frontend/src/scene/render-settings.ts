/**
 * Transient viewport render settings — not persisted, not part of the scene IR.
 * `texturePbr` toggles between real scanned PBR sets (true) and the procedural
 * fallback (false), so the same materials can be A/B compared at runtime.
 */
import { create } from 'zustand'

interface RenderSettings {
  texturePbr: boolean
  setTexturePbr: (v: boolean) => void
  toggleTexturePbr: () => void
}

export const useRenderSettings = create<RenderSettings>((set) => ({
  texturePbr: true,
  setTexturePbr: (v) => set({ texturePbr: v }),
  toggleTexturePbr: () => set((s) => ({ texturePbr: !s.texturePbr })),
}))
