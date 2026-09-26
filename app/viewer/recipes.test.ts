import { evaluateRecipe, parseRecipe } from '@pascal-app/core/procedural-items'
import { CATALOG, RECIPES } from '@wright/engine'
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
