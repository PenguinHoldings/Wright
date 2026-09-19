import { describe, expect, it, vi } from 'vitest'
import { applyWrightViewerQuality, WRIGHT_DISABLE_PASCAL_POST_FX } from './viewer-quality'

describe('Wright viewer quality defaults', () => {
  it('keeps Pascal beta post-processing disabled until its WebGPU pipeline is safe', () => {
    expect(WRIGHT_DISABLE_PASCAL_POST_FX).toBe(true)
  })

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
