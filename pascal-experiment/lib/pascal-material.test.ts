import { beforeEach, describe, expect, it } from 'vitest'
import { useScene } from '@pascal-app/core'
import { ensureWrightSceneMaterial, wrightMaterialRef, wrightSceneMaterial } from './pascal-material'

describe('Wright materials in Pascal', () => {
  beforeEach(() => {
    useScene.getState().clearScene()
  })

  it('creates a stable scene reference with the requested visible color', () => {
    const finish = { name: 'muted sage', color: '#93a08c' }
    const material = wrightSceneMaterial(finish)

    expect(wrightMaterialRef(finish)).toBe(`scene:${material.id}`)
    expect(material.material.preset).toBe('plaster')
    expect(material.material.properties?.color).toBe(finish.color)
  })

  it('registers a finish once in the active Pascal scene', () => {
    const finish = { name: 'warm smoked oak', color: '#72543d' }
    const first = ensureWrightSceneMaterial(finish)
    const second = ensureWrightSceneMaterial(finish)

    expect(second).toBe(first)
    expect(Object.keys(useScene.getState().materials)).toEqual([first.replace('scene:', '')])
  })
})
