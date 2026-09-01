import { describe, expect, it, vi } from 'vitest'
import { applyWrightViewerQuality } from './viewer-quality'

describe('Wright viewer quality defaults', () => {
  it('opens with PBR assets and without illustrative edges', () => {
    const viewer = {
      setShading: vi.fn(), setTextures: vi.fn(), setEdges: vi.fn(),
      setShadows: vi.fn(), setSceneTheme: vi.fn(),
    }
    applyWrightViewerQuality(viewer)

    expect(viewer.setShading).toHaveBeenCalledWith('rendered')
    expect(viewer.setTextures).toHaveBeenCalledWith(true)
    expect(viewer.setEdges).toHaveBeenCalledWith('off')
    expect(viewer.setShadows).toHaveBeenCalledWith(true)
    expect(viewer.setSceneTheme).toHaveBeenCalledWith('studio')
  })
})
