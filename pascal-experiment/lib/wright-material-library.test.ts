import { describe, expect, it } from 'vitest'
import { getCatalogMaterialById } from '@pascal-app/core'
import { DEFAULT_SCENE } from './default-scene'
import { wrightToPascal } from './wright-pascal'
import {
  registerWrightGraphMaterials,
  wrightLibraryMaterialId,
  wrightMaterialCatalogItem,
} from './wright-material-library'

describe('Wright PBR material library', () => {
  it('maps natural finishes to untinted multi-map sets at metric scale', () => {
    const item = wrightMaterialCatalogItem({ name: 'warm smoked oak', color: '#72543d' }, 'https://wright.test')

    expect(item?.id).toBe('wright-light-oak')
    expect(item?.preset.maps).toEqual({
      albedoMap: 'https://wright.test/textures/laminate/laminate_floor_02_diff_2k.jpg',
      normalMap: 'https://wright.test/textures/laminate/laminate_floor_02_nor_gl_2k.jpg',
      roughnessMap: 'https://wright.test/textures/laminate/laminate_floor_02_rough_2k.jpg',
      aoMap: 'https://wright.test/textures/laminate/laminate_floor_02_ao_2k.jpg',
      displacementMap: 'https://wright.test/textures/laminate/laminate_floor_02_disp_2k.jpg',
    })
    expect(item?.preset.mapProperties.color).toBe('#ffffff')
    expect(item?.preset.mapProperties.repeatX).toBeCloseTo(0.5)
    expect(item?.preset.mapProperties.repeatY).toBeCloseTo(0.5)
  })

  it('keeps paint colors distinct while sharing the plaster photography', () => {
    const sage = wrightMaterialCatalogItem({ name: 'muted sage', color: '#93a08c' }, 'https://wright.test')
    const white = wrightMaterialCatalogItem({ name: 'warm white', color: '#eeeae2' }, 'https://wright.test')

    expect(sage?.id).not.toBe(white?.id)
    expect(sage?.preset.maps.albedoMap).toBe(white?.preset.maps.albedoMap)
    expect(sage?.preset.mapProperties.color).toBe('#93a08c')
    expect(wrightLibraryMaterialId({ name: 'experimental resin', color: '#000000' })).toBeNull()
  })

  it('keeps Galala on the warm honed stone scan rather than outdoor flagstone', () => {
    const galala = wrightMaterialCatalogItem({ name: 'Galala limestone', color: '#c8bfa8' }, 'https://wright.test')

    expect(galala?.id).toBe('wright-galala-limestone')
    expect(galala?.preset.maps.albedoMap).toContain('/textures/marble/marble_01_diff_2k.jpg')
    expect(galala?.preset.mapProperties.repeatX).toBeCloseTo(0.5)
  })

  it('rebuilds persisted runtime definitions from Wright graph metadata', () => {
    const graph = wrightToPascal(DEFAULT_SCENE)
    const slab = Object.values(graph.nodes).find((node) => node.type === 'slab') as { slots: Record<string, string> }
    slab.slots.surface = 'scene:legacy-color-only-oak'
    registerWrightGraphMaterials(graph, 'https://wright.test')

    expect(getCatalogMaterialById('wright-light-oak')?.preset.maps.albedoMap).toBe('https://wright.test/textures/laminate/laminate_floor_02_diff_2k.jpg')
    expect(getCatalogMaterialById('wright-painted-plaster-eeeae2')?.source).toBe('workspace')
    expect(slab.slots.surface).toBe('library:wright-light-oak')
  })
})
