import { evaluateRecipe, parseRecipe } from '@pascal-app/core/procedural-items'
import { CATALOG, PLANS, RECIPES, SEEDS, compile, defaultDesign, tasteDesign } from '@wright/engine'
import { describe, expect, it } from 'vitest'

describe('procedural furniture recipes', () => {
  it.each(Object.entries(RECIPES))('%s parses in Pascal', (_id, recipe) => {
    expect(() => parseRecipe(recipe)).not.toThrow()
  })

  it('every catalog model evaluates with its parameters', () => {
    const failures: string[] = []
    for (const e of CATALOG) {
      if (!e.model) continue
      try {
        const recipe = parseRecipe(RECIPES[e.model.recipe as keyof typeof RECIPES])
        const result = evaluateRecipe(recipe, e.model.params)
        if (!result.shapes.length) failures.push(`${e.id}: no shapes`)
        for (const slot of Object.keys(e.model.colors)) {
          if (!recipe.slots.some((s) => s.id === slot)) failures.push(`${e.id}: unknown colour slot ${slot}`)
        }
      } catch (err) {
        failures.push(`${e.id}: ${(err as Error).message}`)
      }
    }
    expect(failures).toEqual([])
  })
})

describe('decor', () => {
  it('every decor piece in real designs evaluates, and rooms are styled', () => {
    const failures: string[] = []
    let count = 0
    for (const d of [defaultDesign(PLANS[0]!.id, 'boho'), defaultDesign(PLANS[1]!.id, 'sand-linen'), tasteDesign(PLANS[0]!.id, SEEDS[6]!.profile)]) {
      const scene = compile(d).scene
      for (const x of scene.decor) {
        count++
        try {
          const result = evaluateRecipe(parseRecipe(RECIPES[x.kind]), x.model.params)
          if (!result.shapes.length) failures.push(`${x.id}: no shapes`)
        } catch (err) { failures.push(`${x.id}: ${(err as Error).message}`) }
      }
      // No 'cushion': a sofa shown as a real model has its own, and ours are only drawn on drawn sofas.
      for (const kind of ['curtain', 'table_lamp', 'plant']) expect(scene.decor.some((x) => x.kind === kind), `${d.look} has ${kind}`).toBe(true)
    }
    expect(failures).toEqual([])
    expect(count).toBeGreaterThan(30)
  })
})
