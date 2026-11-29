import { describe, expect, it } from 'vitest'
import { dictionariesForTest } from '@/i18n'
import { draftInput, moveTo, problemKey, toggleChosen, type Listing } from './listing'

describe('moveTo', () => {
  it('moves a photo and keeps the others in order', () => {
    expect(moveTo(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b'])
    expect(moveTo(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a'])
    expect(moveTo(['a', 'b', 'c'], 'b', 9)).toEqual(['a', 'c', 'b'])
    expect(moveTo(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
  })
})

describe('toggleChosen', () => {
  it('adds a photo last and takes it out again', () => {
    const a = { source: 'asset' as const, photo_id: 'p1' }
    const b = { source: 'asset' as const, photo_id: 'p2' }
    expect(toggleChosen([a], b)).toEqual([a, b])
    expect(toggleChosen([a, b], a)).toEqual([b])
    // A gallery photo and an exit photo of the same id are two photos.
    expect(toggleChosen([a], { source: 'inventory', photo_id: 'p1' })).toHaveLength(2)
  })
})

describe('draftInput', () => {
  it('starts from the listing as read, with safe defaults', () => {
    const l = { id: 'l1', state: 'draft', title: 'T2', photos: [{ source: 'asset', photo_id: 'p1' }], version: 3 } as Listing
    expect(draftInput(l)).toEqual({ title: 'T2', body: '', available_on: undefined, furnished: false, rent_cents: 0, charges_cents: 0,
      charges_mode: 'provision', deposit_cents: 0, photos: [{ source: 'asset', photo_id: 'p1' }] })
  })
})

describe('problem words', () => {
  // Every code without an amount has French and English words; the others
  // read as the API's detail, which carries the amount.
  const codes = ['title', 'body', 'available_on', 'rent', 'furnished', 'charges_mode', 'surface', 'main_rooms', 'dpe', 'dpe_expired', 'ges_class',
    'energy_cost', 'reference_rent', 'relocation_index']
  it.each(codes)('%s', (c) => {
    for (const lang of ['fr', 'en'] as const) expect(dictionariesForTest[lang][problemKey(c)]).toBeTruthy()
  })
  it('a code with an amount has no words of its own', () => {
    for (const c of ['deposit', 'rent_above_ceiling', 'rent_above_relocation', 'dpe_forbidden']) expect(dictionariesForTest.fr[problemKey(c)]).toBeUndefined()
  })
})
