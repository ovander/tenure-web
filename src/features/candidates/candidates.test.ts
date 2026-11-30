import { describe, expect, it } from 'vitest'
import { categoryLabel, isOpen, personName, ratio, type DocumentRules } from './candidates'

describe('ratio', () => {
  it('reads basis points as a multiple of the rent, rounded down to the hundredth', () => {
    expect(ratio(30219)).toBe(3.02)
    expect(ratio(65384)).toBe(6.53)
    expect(ratio(10000)).toBe(1)
    expect(ratio(9999)).toBe(0.99)
    expect(ratio(0)).toBe(0)
  })
  it('has no ratio without one', () => {
    expect(ratio(undefined)).toBeUndefined()
    expect(ratio(null)).toBeUndefined()
  })
})

describe('categoryLabel', () => {
  const rules: DocumentRules = { categories: [{ code: 'identity', label: 'Pièce d’identité' }], required: {} }
  it('names a category by the rules, else by its code', () => {
    expect(categoryLabel(rules, 'identity')).toBe('Pièce d’identité')
    expect(categoryLabel(rules, 'other')).toBe('other')
    expect(categoryLabel(undefined, 'identity')).toBe('identity')
    expect(categoryLabel(rules, undefined)).toBe('')
  })
})

describe('personName and isOpen', () => {
  it('joins the names present', () => {
    expect(personName({ first_name: 'Test', last_name: 'Exemple' })).toBe('Test Exemple')
    expect(personName({ last_name: 'Exemple' })).toBe('Exemple')
  })
  it('says only an open file can change', () => {
    expect(isOpen({ state: 'open' })).toBe(true)
    expect(isOpen({ state: 'chosen' })).toBe(false)
    expect(isOpen(null)).toBe(false)
  })
})
