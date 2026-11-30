import { describe, expect, it } from 'vitest'
import { categoryLabel, isOpen, missingIncome, personName, ratio, type CandidateFile, type DocumentRules } from './candidates'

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

describe('missingIncome', () => {
  const file = (people: { role: 'applicant' | 'guarantor'; monthly_income_cents?: number }[], a: Record<string, number | undefined>) =>
    ({ people, assessment: { people: [], complete: false, ...a } }) as unknown as CandidateFile
  it('says whose income a missing ratio lacks', () => {
    expect(missingIncome(file([{ role: 'applicant' }], { rent_cents: 70000 }), false)).toBe('applicant')
    expect(missingIncome(file([{ role: 'applicant' }], { rent_cents: 70000 }), true)).toBe('applicant')
    const g = file([{ role: 'applicant', monthly_income_cents: 210000 }, { role: 'guarantor' }], { rent_cents: 70000, ratio_bp: 30000 })
    expect(missingIncome(g, false)).toBeUndefined()
    expect(missingIncome(g, true)).toBe('guarantor')
  })
  it('says nothing when « — » is enough: no rent, no applicant, or a ratio', () => {
    expect(missingIncome(file([{ role: 'applicant' }], {}), false)).toBeUndefined()
    expect(missingIncome(file([{ role: 'guarantor' }], { rent_cents: 70000 }), true)).toBeUndefined()
    expect(missingIncome(file([{ role: 'applicant', monthly_income_cents: 1 }], { rent_cents: 1, ratio_bp: 10000, with_guarantors_bp: 10000 }), true)).toBeUndefined()
    expect(missingIncome(undefined, false)).toBeUndefined()
  })
})
