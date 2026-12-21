import { afterEach, describe, expect, it } from 'vitest'
import { setLanguage } from '@/i18n'
import { changedFields, changedLabels } from './activity'

afterEach(() => setLanguage('fr'))

describe('changedFields', () => {
  it('lists changed fields, nested values compared by content, bookkeeping ignored', () => {
    expect(
      changedFields(
        { address: 'a', lot: '', shares: [{ bp: 10000 }], version: 1, updated_at: 'x' },
        { address: 'b', lot: '', shares: [{ bp: 10000 }], version: 2, updated_at: 'y', dpe_class: 'C' },
      ),
    ).toEqual(['address', 'dpe_class'])
    expect(changedFields(null, null)).toEqual([])
  })
})

// The views tenure-api records in the trail of an asset or a lease, as its
// OpenAPI names them (api/openapi.json): every field they carry has a label in
// the activity list, never its JSON key (ANO-10, #184).
const trailViews = [
  'portfolio.AssetView', 'portfolio.DiagnosticView', 'portfolio.TenantView', 'lease.View', 'lease.GuaranteeView', 'lease.DocumentView',
  'lease.InventoryView', 'listing.View', 'listing.PhotoView', 'inventory.LayoutView', 'inventory.CaptureView', 'inventory.SignaturesView',
  'inventory.DeductionView', 'inventory.GridView', 'payment.View', 'billing.DocView', 'charge.ReconView', 'maintenance.Incident',
  'candidate.View', 'document.View',
]
const raw = Object.values(import.meta.glob('/api/openapi.json', { query: '?raw', import: 'default', eager: true }))[0] as string
const schemas = (JSON.parse(raw) as { definitions: Record<string, { properties?: Record<string, unknown> }> }).definitions
const ignored = new Set(['version', 'created_at', 'updated_at', 'created_by', 'updated_by'])
const fields = [...new Set(trailViews.flatMap((v) => Object.keys(schemas[v]?.properties ?? {})))].filter((k) => !ignored.has(k)).sort()

describe('changedLabels', () => {
  it('names the changed fields in the reader’s language, an unknown one as it is', () => {
    expect(changedLabels({ body: '', due_day: 1, zz_unknown: 1 }, { body: 'x', due_day: 5, zz_unknown: 2 })).toEqual(['Texte de l’annonce', 'Jour d’échéance', 'zz_unknown'])
    setLanguage('en')
    expect(changedLabels({ body: '' }, { body: 'x' })).toEqual(['Listing text'])
  })
  it('reads every trail view of the API', () => {
    for (const v of trailViews) expect(schemas[v], v).toBeDefined()
    expect(fields.length).toBeGreaterThan(100)
  })
  // Two fields never share a label, or one change would read as the other (Graphify, #185).
  it.each(['fr', 'en'] as const)('gives each field its own label in %s', (l) => {
    setLanguage(l)
    const labels = fields.map((f) => changedLabels({ [f]: 1 }, { [f]: 2 })[0])
    expect(labels.filter((x, i) => labels.indexOf(x) !== i)).toEqual([])
    expect(changedLabels({ energy_cost_year: 1, energy_cost_year_from: 1 }, { energy_cost_year: 2, energy_cost_year_from: 2 })).toHaveLength(2)
  })
  it.each(fields)('labels the field %s', (f) => {
    for (const l of ['fr', 'en'] as const) {
      setLanguage(l)
      expect(changedLabels({ [f]: 1 }, { [f]: 2 })[0], `${l}.${f}`).not.toBe(f)
    }
  })
})
