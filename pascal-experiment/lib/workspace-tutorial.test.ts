import { describe, expect, it } from 'vitest'
import {
  completeWorkspaceTutorial,
  hasCompletedWorkspaceTutorial,
  WORKSPACE_TUTORIAL_STEPS,
  WORKSPACE_TUTORIAL_STORAGE_KEY,
} from '../components/workspace-tutorial'

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
}

describe('workspace tutorial', () => {
  it('keeps the homeowner tour to four actionable steps', () => {
    expect(WORKSPACE_TUTORIAL_STEPS).toHaveLength(4)
    expect(WORKSPACE_TUTORIAL_STEPS.map((step) => step.id)).toEqual(['navigate', 'edit', 'ask', 'review'])
    expect(WORKSPACE_TUTORIAL_STEPS.every((step) => step.title.length < 36 && step.body.length < 130)).toBe(true)
  })

  it('persists completion without depending on a browser global', () => {
    const storage = memoryStorage()
    expect(hasCompletedWorkspaceTutorial(storage)).toBe(false)
    completeWorkspaceTutorial(storage)
    expect(storage.getItem(WORKSPACE_TUTORIAL_STORAGE_KEY)).toBe('1')
    expect(hasCompletedWorkspaceTutorial(storage)).toBe(true)
  })

  it('treats storage failures as a usable, incomplete tour', () => {
    const brokenStorage = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
    }
    expect(hasCompletedWorkspaceTutorial(brokenStorage)).toBe(false)
    expect(() => completeWorkspaceTutorial(brokenStorage)).not.toThrow()
  })
})
