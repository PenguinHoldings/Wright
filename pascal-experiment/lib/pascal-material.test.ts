import { beforeEach, describe, expect, it } from 'vitest'
import { getCatalogMaterialById, useScene } from '@pascal-app/core'
import { ensureWrightSceneMaterial, wrightMaterialRef, wrightSceneMaterial } from './pascal-material'

describe('Wright materials in Pascal', () => {
  beforeEach(() => {
    useScene.getState().clearScene()
  })

  it('uses a stable PBR library reference for a mapped Wright finish', () => {
    const finish = { name: 'muted sage', color: '#93a08c' }
    const material = wrightSceneMaterial(finish)

    expect(wrightMaterialRef(finish)).toBe('library:wright-painted-plaster-93a08c')
    expect(material.material.preset).toBe('plaster')
    expect(material.material.properties?.color).toBe(finish.color)
  })

  it('registers mapped finishes in the runtime PBR catalog instead of the scene fallback', () => {
    const finish = { name: 'warm smoked oak', color: '#72543d' }
    const first = ensureWrightSceneMaterial(finish)
    const second = ensureWrightSceneMaterial(finish)

    expect(second).toBe(first)
    expect(first).toBe('library:wright-light-oak')
    expect(Object.keys(useScene.getState().materials)).toEqual([])
    expect(getCatalogMaterialById('wright-light-oak')?.preset.maps.normalMap).toContain('/textures/laminate/laminate_floor_02_nor_gl_2k.jpg')
  })

  it('keeps an unknown custom finish as a persisted scene material', () => {
    const finish = { name: 'experimental resin', color: '#72543d' }
    const reference = ensureWrightSceneMaterial(finish)

    expect(reference).toMatch(/^scene:mat_wright-experimental-resin-/)
    expect(Object.keys(useScene.getState().materials)).toEqual([reference.replace('scene:', '')])
  })
})
