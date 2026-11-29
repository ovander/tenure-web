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
  })
})
