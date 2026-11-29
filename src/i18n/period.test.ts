import { describe, expect, it } from 'vitest'
import { periodLabel } from './period'

describe('periodLabel', () => {
  it('names every period key in words, never as its key (#123)', () => {
    expect(periodLabel('2026-11')).toBe('novembre 2026')
    expect(periodLabel('2026-W48')).toBe('semaine 48 de 2026')
    expect(periodLabel('2026-11-05')).toBe('05/11/2026')
    expect(periodLabel('2026-11-05-07')).toBe('05/11/2026, 7 h')
    expect(periodLabel('2025')).toBe('2025')
    expect(periodLabel(null)).toBe('')
    expect(periodLabel(undefined)).toBe('')
  })
  it('leaves a key out of range as it is (Graphify, #124)', () => {
    for (const k of ['2026-W00', '2026-W54', '2026-W99', '2026-13', '2026-13-01', '2026-02-32', '2026-11-05-24']) expect(periodLabel(k)).toBe(k)
  })
})
