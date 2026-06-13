import { describe, it, expect, beforeEach } from 'vitest'
import { useUndoStack } from './undo-stack'
import { useScene } from './store'
import type { ItemNode } from './types'

const sofa = (id: string): ItemNode => ({
  id, type: 'item', assetKey: 'sofa.leather_classic', position: [2, 2], rotation: 0,
  dimensions: { width: 2.4, depth: 0.95, height: 0.85 },
})

beforeEach(() => {
  useScene.getState().resetToTemplate()
  useUndoStack.getState().clear()
})

describe('undo-stack', () => {
  it('undoes and redoes a single edit batch', () => {
    const u = useUndoStack.getState()
    u.begin()
    useScene.getState().addItem(sofa('a'))
    u.commit()

    expect(useScene.getState().scene.items).toHaveLength(1)
    expect(useUndoStack.getState().canUndo()).toBe(true)

    expect(useUndoStack.getState().undo()).toBe(true)
    expect(useScene.getState().scene.items).toHaveLength(0)

    expect(useUndoStack.getState().redo()).toBe(true)
    expect(useScene.getState().scene.items).toHaveLength(1)
  })

  it('treats a multi-edit turn as one undo step', () => {
    const u = useUndoStack.getState()
    u.begin()
    useScene.getState().addItem(sofa('a'))
    useScene.getState().addItem(sofa('b'))
    u.commit()

    expect(useScene.getState().scene.items).toHaveLength(2)
    useUndoStack.getState().undo()
    expect(useScene.getState().scene.items).toHaveLength(0) // both gone in one undo
  })

  it('drops a no-op turn (scene unchanged) so it adds no step', () => {
    const u = useUndoStack.getState()
    u.begin()
    // no mutation
    u.commit()
    expect(useUndoStack.getState().canUndo()).toBe(false)
  })

  it('clears the redo future when a new edit is committed', () => {
    const u = useUndoStack.getState()
    u.begin(); useScene.getState().addItem(sofa('a')); u.commit()
    useUndoStack.getState().undo()
    expect(useUndoStack.getState().canRedo()).toBe(true)

    // A fresh edit should discard the redo branch.
    useUndoStack.getState().begin(); useScene.getState().addItem(sofa('b')); useUndoStack.getState().commit()
    expect(useUndoStack.getState().canRedo()).toBe(false)
  })

  it('returns false when there is nothing to undo/redo', () => {
    expect(useUndoStack.getState().undo()).toBe(false)
    expect(useUndoStack.getState().redo()).toBe(false)
  })
})
