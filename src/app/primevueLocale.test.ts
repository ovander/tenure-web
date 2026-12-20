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

// The other texts (date picker navigation, filters, file upload) are shown or
// read aloud too: none keeps PrimeVue's English default in French (#178).
describe('primevueLocale texts', () => {
  const defaults = (defaultOptions.locale ?? {}) as unknown as Record<string, unknown>
  const texts = Object.keys(defaults).filter((k) => typeof defaults[k] === 'string' || Array.isArray(defaults[k]))
  // The same in French.
  const same = new Set(['am', 'pm'])
  it.each(['fr', 'en'] as const)('%s has every text', (l) => {
    const loc = primevueLocale[l] as Record<string, unknown>
    for (const k of texts) expect(loc[k], `${l}.${k}`).toBeTruthy()
  })
  it('French replaces every English text', () => {
    const fr = primevueLocale.fr as Record<string, unknown>
    for (const k of texts) if (!same.has(k)) expect(fr[k], k).not.toEqual(defaults[k])
  })
})

