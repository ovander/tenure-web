import { describe, expect, it } from 'vitest'
import { nextDates, termEnd } from './nextDates'
import type { Lease } from '@/features/lease/store'

const lease = (x: Partial<Lease>): Lease => ({ id: 'l1', kind: 'unfurnished', state: 'active', start_on: '2026-01-01', term_months: 36, asset_ids: ['a1'], ...x })

describe('termEnd', () => {
  it('is the day before the same day n months later', () => {
    expect(termEnd('2026-01-01', 36)).toBe('2028-12-31')
    expect(termEnd('2026-03-15', 12)).toBe('2027-03-14')
    expect(termEnd('2026-11-01', 2)).toBe('2026-12-31')
  })
})

describe('nextDates', () => {
  it('lists notice ends, term ends (tacitly renewed) and revision months, soonest first', () => {
    const out = nextDates([
      lease({ id: 'n', state: 'notice', end_on: '2027-01-31' }),
      lease({ id: 'r', start_on: '2020-02-01', term_months: 36, irl_ref_quarter: '2025-Q4', revision_month: 2 }),
      lease({ id: 'm', kind: 'mobility', start_on: '2026-03-01', term_months: 6 }),
      lease({ id: 'x', state: 'draft', start_on: '2026-12-01' }),
    ], '2026-11-04')
    expect(out.map((d) => `${d.kind}:${d.lease.id}:${d.on}`)).toEqual([
      'notice_end:n:2027-01-31', 'revision:r:2027-02-01', 'term_end:r:2029-01-31',
    ])
  })

  it('puts this month’s revision in, and never a revision before the lease starts', () => {
    const out = nextDates([
      lease({ id: 'a', irl_ref_quarter: 'q', revision_month: 11, start_on: '2025-11-01', term_months: 0 }),
      lease({ id: 'b', irl_ref_quarter: 'q', revision_month: 12, start_on: '2026-12-01', term_months: 0 }),
    ], '2026-11-04')
    expect(out.map((d) => `${d.lease.id}:${d.on}`)).toEqual(['a:2026-11-01', 'b:2027-12-01'])
  })
})
