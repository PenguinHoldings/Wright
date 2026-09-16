'use client'

import { createContext, useContext, type Dispatch, type SetStateAction } from 'react'
import type { WrightAsset, WrightScene } from '@/lib/wright-types'

export type Stage = 'viewport' | 'references' | 'bill' | 'drawings' | 'renders' | 'build' | 'plan' | 'handover'
export interface ReferenceCard { id: string; url: string; label: string; pinned: boolean }
export interface RenderCard { id: string; url: string; createdAt: number; mode: 'viewport' | 'ai' }

export interface ExperimentContextValue {
  scene: WrightScene
  assets: WrightAsset[]
  stage: Stage
  setStage: Dispatch<SetStateAction<Stage>>
  references: ReferenceCard[]
  setReferences: Dispatch<SetStateAction<ReferenceCard[]>>
  renders: RenderCard[]
  setRenders: Dispatch<SetStateAction<RenderCard[]>>
  budget: number | null
  setBudget: Dispatch<SetStateAction<number | null>>
  /** React-only budget update for a budget already committed by a governed transaction. */
  setBudgetLocal?: Dispatch<SetStateAction<number | null>>
  requestCapture: (renderWithAi?: boolean) => void
  openDirectionStudy: () => void
  saveStatus: string
  source: string
}

export const ExperimentContext = createContext<ExperimentContextValue | null>(null)

export function useExperiment(): ExperimentContextValue {
  const context = useContext(ExperimentContext)
  if (!context) throw new Error('ExperimentContext is missing')
  return context
}
