import { describe, expect, it } from 'vitest'
import { defaultOptions } from '@primevue/core/config'
import { primevueLocale } from './primevueLocale'

// PrimeVue's accessibility labels (close buttons, paginators) are read by a
// screen reader: each one has its French and English text, never PrimeVue's
// English default left in the French UI (ovander/tenure-web#141).
describe('primevueLocale aria', () => {
  const defaults = defaultOptions.locale?.aria as Record<string, string>
  // A placeholder only, or the same word in French.
  const same = new Set(['slideNumber', 'navigation', 'pageLabel'])
  it.each(['fr', 'en'] as const)('%s has every label', (l) => {
    const aria = (primevueLocale[l] as { aria?: Record<string, string> }).aria ?? {}
    expect(Object.keys(aria).sort()).toEqual(Object.keys(defaults).sort())
    for (const [k, v] of Object.entries(aria)) expect(v, k).not.toBe('')
  })
  it('French replaces every English default', () => {
    const aria = (primevueLocale.fr as { aria?: Record<string, string> }).aria ?? {}
    for (const [k, v] of Object.entries(defaults)) if (!same.has(k)) expect(aria[k], k).not.toBe(v)
  })
  it('keeps the placeholders of the labels that take one', () => {
    for (const l of ['fr', 'en'] as const) {
      const aria = (primevueLocale[l] as { aria?: Record<string, string> }).aria ?? {}
      for (const [k, v] of Object.entries(defaults)) for (const ph of v.match(/\{\w+\}/g) ?? []) expect(aria[k], `${l}.${k}`).toContain(ph)
    }
  })
})
