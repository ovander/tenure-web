import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const calls: { method: string; path: string; body?: unknown; fields?: unknown; file?: string; ifMatch?: unknown }[] = []
vi.mock('@/api/client', () => ({
  api: {
    get: vi.fn(async (path: string) => {
      calls.push({ method: 'GET', path })
      return { data: path.includes('/documents?') || path === '/documents' ? { items: [] } : { id: 'l1', items: [], total: 0 }, status: 200 }
    }),
    post: vi.fn(async (path: string, body?: unknown) => {
      calls.push({ method: 'POST', path, body })
      return { data: { id: 'x' }, status: 201 }
    }),
    put: vi.fn(async (path: string, body: unknown, opts: { ifMatch?: unknown }) => {
      calls.push({ method: 'PUT', path, body, ifMatch: opts?.ifMatch })
      return { data: { id: 'x' }, status: 200 }
    }),
    upload: vi.fn(async (path: string, fields: unknown, file: File) => {
      calls.push({ method: 'UPLOAD', path, fields, file: file.name })
      return { data: { id: 'doc1' }, status: 201 }
    }),
  },
}))

const { useLeases, toLeaseInput, nextActions, guarantorOf, tenantName, amendable } = await import('./store')

beforeEach(() => {
  setActivePinia(createPinia())
  calls.length = 0
})

describe('lease store', () => {
  it('follows tenure-api lifecycle', () => {
    expect(nextActions).toEqual({ draft: ['activate'], active: ['notice'], notice: ['end'], ended: ['close'], closed: [] })
  })

  it('builds the PUT body from a lease, without its server fields', () => {
    const input = toLeaseInput({
      id: 'l1', state: 'draft', version: 3, kind: 'unfurnished', asset_ids: ['a1'], tenants: [{ tenant_id: 't1', solidary: true }],
      start_on: '2026-12-01', end_on: '', rent_cents: 80000, rent_breakdown: [], mobility_reason: undefined,
    })
    expect(input).not.toHaveProperty('id')
    expect(input).not.toHaveProperty('state')
    expect(input).not.toHaveProperty('version')
    expect(input.end_on).toBeUndefined()
    expect(input.rent_breakdown).toBeUndefined()
    expect(input.rent_cents).toBe(80000)
  })

  it('keeps the previous rent and the long vacancy of a draft (#151)', () => {
    const base = { id: 'l1', state: 'draft' as const, version: 1, kind: 'unfurnished' as const, asset_ids: ['a1'], tenants: [], start_on: '2026-12-01', rent_cents: 70000 }
    expect(toLeaseInput({ ...base, previous_rent_cents: 65000 }).previous_rent_cents).toBe(65000)
    expect(toLeaseInput({ ...base, no_recent_tenant: true }).no_recent_tenant).toBe(true)
  })

  it('sends transitions, guarantee edits with their version, and uploads linked to the lease', async () => {
    const s = useLeases()
    await s.transition('l1', 'notice', '2029-11-30')
    await s.saveGuarantee('l1', { kind: 'deposit', amount_cents: 80000 })
    await s.saveGuarantee('l1', { kind: 'deposit', status: 'settled' }, { id: 'g1', version: 2 })
    await s.upload('contract', { id: 'l1', asset_ids: ['a1', 'a2'] }, new File(['x'], 'signé.pdf'), 'doc-ct')
    expect(calls).toEqual([
      { method: 'POST', path: '/leases/l1/transitions', body: { action: 'notice', end_on: '2029-11-30' } },
      { method: 'POST', path: '/leases/l1/guarantees', body: { kind: 'deposit', amount_cents: 80000 } },
      { method: 'PUT', path: '/guarantees/g1', body: { kind: 'deposit', status: 'settled' }, ifMatch: 2 },
      { method: 'UPLOAD', path: '/documents', fields: { class: 'contract', lease_id: 'l1', asset_id: 'a1', signs_document_id: 'doc-ct' }, file: 'signé.pdf' },
    ])
  })

  it('amends only a current lease, and posts the amendment as given', async () => {
    expect(['draft', 'active', 'notice', 'ended', 'closed'].filter((st) => amendable({ state: st as never }))).toEqual(['active', 'notice'])
    const s = useLeases()
    await s.amend('l1', { kind: 'rent', effective_on: '2026-12-01', rent_cents: 82000, reason: 'accord' })
    expect(calls).toEqual([{ method: 'POST', path: '/leases/l1/amendments', body: { kind: 'rent', effective_on: '2026-12-01', rent_cents: 82000, reason: 'accord' } }])
  })

  it('reads guarantors and names tenants', () => {
    expect(guarantorOf({ guarantor: { name: 'Paul' } as never }).name).toBe('Paul')
    expect(guarantorOf({})).toEqual({})
    expect(tenantName({ names: ['Nina Faure', 'Léo Faure'] })).toBe('Nina Faure, Léo Faure')
    expect(tenantName(undefined)).toBe('')
  })
})

describe('blockerSubject', () => {
  it('names the diagnostic, the asset and the end of an expired validity, never an id', async () => {
    const { blockerSubject } = await import('./store')
    const name = (id: string) => (id === 'a1' ? '12 rue des Lilas, Lyon' : undefined)
    expect(blockerSubject({ asset_id: 'a1', diagnostic: 'dpe' }, name)).toBe('DPE · 12 rue des Lilas, Lyon')
    expect(blockerSubject({ asset_id: 'a1', diagnostic: 'electricity', valid_until: '2026-03-31' }, name)).toBe('Électricité · 12 rue des Lilas, Lyon · valable jusqu’au 31/03/2026')
    expect(blockerSubject({ asset_id: 'unknown' }, name)).toBe('')
    expect(blockerSubject({}, name)).toBe('')
  })
})
