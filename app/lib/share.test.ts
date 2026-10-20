/**
 * Share links carry the design itself: what the friend opens must be the home that was shared,
 * including a designer-led home's empty, not-yet-designed rooms.
 */
import { compile, defaultDesign } from '@wright/engine'
import { describe, expect, it } from 'vitest'
import { decodeDesign, encodeDesign } from './share'

describe('share links', () => {
  it('keep a designer-led home designer-led', () => {
    const d = { ...defaultDesign('compound-3br-165'), designer: true }
    const back = decodeDesign(encodeDesign(d))
    expect(back?.designer).toBe(true)
    expect(compile(back!).bom.total).toBe(compile(d).bom.total)
    expect(compile(back!).bom.total).not.toBe(compile({ ...d, designer: undefined }).bom.total)
  })

  it('leave a look home as it was', () => {
    const back = decodeDesign(encodeDesign(defaultDesign('compound-3br-165')))
    expect(back?.designer).toBeUndefined()
  })
})
