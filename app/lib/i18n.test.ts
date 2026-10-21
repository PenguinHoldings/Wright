import { describe, expect, it } from 'vitest'
import { COMPOUNDS, TIERS, unitBook, unitPlan } from '@wright/engine'
import { iso, kindLabel, money, phrase, pickLang, roomName, t, UI, type UIKey } from './i18n'

describe('i18n', () => {
  it('every UI string exists in English and Arabic', () => {
    const en = Object.keys(UI.en).sort(), ar = Object.keys(UI.ar).sort()
    expect(ar).toEqual(en)
    for (const k of en) {
      expect(UI.en[k as UIKey], k).toBeTypeOf('string')
      expect(UI.ar[k as UIKey], k).toBeTypeOf('string')
      // Same placeholders in both.
      const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()
      expect(vars(UI.ar[k as UIKey]), k).toEqual(vars(UI.en[k as UIKey]))
    }
  })

  it('Arabic copy uses Western digits, like the prices', () => {
    for (const [k, v] of Object.entries(UI.ar)) expect(/[٠-٩]/.test(v), k).toBe(false)
  })

  it('every phrase the unit book writes has Arabic: labels, notes, the basis of ranges, kinds, details, rooms', () => {
    const missing = new Set<string>()
    for (const c of COMPOUNDS) for (const u of c.unitTypes) for (const tier of TIERS) {
      const b = unitBook(unitPlan(c.id, u.id).id, tier)
      for (const r of [...b.rooms, ...b.excluded]) if (roomName('ar', r.name, r.type) === r.name) missing.add(`room ${r.name}`)
      for (const r of b.rooms) {
        for (const f of r.fit) if (!(f.kind === 'sofa-table' || f.kind === 'walkway' || f.kind === 'outside' || f.kind === 'all-fit')) missing.add(`fit ${f.kind}`)
        for (const d of r.decisions) {
          if (kindLabel('ar', d.kind) === d.kind) missing.add(`kind ${d.kind}`)
          if (!(`d_${d.detail.key}` in UI.ar)) missing.add(`detail ${d.detail.key}`)
          for (const o of d.options) for (const l of o.lines) {
            if (phrase('ar', l.label) === l.label) missing.add(`label ${l.label}`)
            if (l.note && phrase('ar', l.note) === l.note) missing.add(`note ${l.note}`)
            if (l.range && phrase('ar', l.range.basis) === l.range.basis) missing.add(`basis ${l.range.basis}`)
          }
        }
      }
    }
    expect([...missing]).toEqual([])
  })

  it('numbers stay left to right inside Arabic, and prices read naturally in each language', () => {
    expect(money('en', 2440000)).toBe('EGP 2,440,000')
    expect(money('ar', 2440000)).toBe('⁦2,440,000⁩ ج.م')
    expect(t('ar', 'bua', { n: 155 })).toBe('⁦155⁩ م²')
    expect(t('en', 'bua', { n: 155 })).toBe('155 m²')
    expect(iso('en', 5)).toBe('5')
  })

  it('the language follows a link, then the cookie, then the browser', () => {
    expect(pickLang('ar-EG,ar;q=0.9', undefined)).toBe('ar')
    expect(pickLang('en-GB', undefined)).toBe('en')
    expect(pickLang('ar-EG', 'en')).toBe('en')
    expect(pickLang('en', 'en', 'ar')).toBe('ar')
  })
})
