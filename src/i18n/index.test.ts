import { afterEach, describe, expect, it } from 'vitest'
import { dictionariesForTest, language, setLanguage, t } from './index'

afterEach(() => setLanguage('fr'))

describe('i18n', () => {
  it('has the same keys in French and English', () => {
    expect(Object.keys(dictionariesForTest.en).sort()).toEqual(Object.keys(dictionariesForTest.fr).sort())
  })
  it('defaults to French and replaces placeholders', () => {
    expect(language.value).toBe('fr')
    expect(t('home.welcome', { name: 'Anne' })).toBe('Bonjour Anne')
  })
  it('switches to English, and anything else is French', () => {
    setLanguage('en')
    expect(t('nav.home')).toBe('Home')
    expect(document.documentElement.lang).toBe('en')
    setLanguage('de')
    expect(t('nav.home')).toBe('Accueil')
  })
  // Every template class tenure renders (tenure-api templates/) has its
  // name, never the class shown in Settings › Templates (#178).
  it.each(['amendment', 'cancellation', 'contract', 'deposit_receipt', 'inventory', 'inventory_completion', 'listing', 'notice', 'receipt',
    'recovery', 'regularisation', 'renewal', 'rent_call', 'restitution', 'revision_notice', 'surety', 'tax_summary'])('names the template %s', (c) => {
    for (const l of ['fr', 'en'] as const) expect((dictionariesForTest[l] as Record<string, string>)[`template.name.${c}`], `${l}.${c}`).toBeTruthy()
  })
})
