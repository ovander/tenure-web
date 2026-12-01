import { describe, expect, it } from 'vitest'
import { dictionariesForTest } from '@/i18n'
import { blockerKey, itemKey, itemLink, setupLink, severityKey, shiftPeriod, stepLink, type Action } from './overview'

const ANOMALIES = ['rent_call_missing', 'job_failed', 'payment_overdue', 'bank_line_stale', 'receipt_missing', 'irl_revision_due', 'regularisation_due',
  'inventory_missing', 'diagnostic_expiring', 'deposit_deadline', 'lease_blocked', 'payment_unmatched', 'lease_warning'] as const
const ACTIONS = ['blocker', 'contract_generate', 'contract_upload', 'activate', 'exit_inventory', 'deposit_settle', 'close', 'lease_create',
  'diagnostic_missing', 'layout', 'rent_check', 'photos', 'listing'] as const
const fmt = { subject: 'Léa — 1 rue A', money: (c: number) => `${c / 100} €`, diag: (k: string) => k.toUpperCase(), job: (j: string) => j, blocker: (b: string) => b }

describe('shiftPeriod', () => {
  it('moves across years both ways', () => {
    expect(shiftPeriod('2026-11', 1)).toBe('2026-12')
    expect(shiftPeriod('2026-12', 1)).toBe('2027-01')
    expect(shiftPeriod('2026-01', -1)).toBe('2025-12')
    expect(shiftPeriod('2026-03', -14)).toBe('2025-01')
  })
})

describe('words', () => {
  it('every kind, step, state, severity and item has French and English words', () => {
    const keys = [
      ...ANOMALIES.map((k) => `overview.kind.${k}`), ...ACTIONS.map((k) => `overview.kind.${k}`),
      ...['diagnostic_expiring', 'deposit_deadline', 'exit_inventory', 'deposit_settle'].map((k) => `overview.kind.${k}.ahead`),
      ...['rent_calls', 'payments', 'receipts', 'bank', 'recovery'].flatMap((k) => [`cockpit.step.${k}`, `cockpit.action.${k}`]),
      ...['done', 'to_do', 'waiting', 'nothing'].map((k) => `cockpit.state.${k}`),
      ...['blocking', 'to_act', 'to_watch'].map((k) => `overview.severity.${k}`),
      ...['profile', 'asset', 'diagnostics', 'lease', 'ready', 'contract', 'entry_inventory', 'activation', 'rent_call', 'associates', 'bank'].map((k) => `setup.item.${k}`),
    ]
    for (const d of [dictionariesForTest.fr, dictionariesForTest.en]) for (const k of keys) expect(d[k], k).toBeTruthy()
  })
  it('a known blocker reads as tenure says it, an unknown one generically', () => {
    expect(blockerKey('lease/deposit-above-cap')).toBe('blocker.lease/deposit-above-cap')
    expect(dictionariesForTest.fr['blocker.lease/deposit-above-cap']).toContain('dépôt de garantie')
    expect(blockerKey('lease/something-new')).toBe('blocker.unknown')
    // A cover that does not say who covers it (tenure-api #349).
    expect(blockerKey('guarantee/cover-incomplete')).toBe('blocker.guarantee/cover-incomplete')
    for (const d of [dictionariesForTest.fr, dictionariesForTest.en]) expect(d['blocker.guarantee/cover-incomplete']).toBeTruthy()
    expect(severityKey('blocking')).toBe('overview.severity.blocking')
    expect(severityKey(undefined)).toBe('overview.severity.to_act')
  })
  it('a day to come reads ahead, a past one since', () => {
    expect(itemKey({ kind: 'diagnostic_expiring', ref: 'dpe', days: -12 }, fmt)).toEqual({ key: 'overview.kind.diagnostic_expiring.ahead', params: expect.objectContaining({ what: 'DPE', days: 12 }) })
    expect(itemKey({ kind: 'diagnostic_expiring', ref: 'dpe', days: 3 }, fmt).key).toBe('overview.kind.diagnostic_expiring')
    expect(itemKey({ kind: 'payment_overdue', amount_cents: 75000, days: 10 }, fmt).params).toEqual(expect.objectContaining({ amount: '750 €', days: 10, subject: fmt.subject }))
    expect(itemKey({ kind: 'regularisation_due', ref: '2025' }, fmt).params.year).toBe('2025')
  })
})

describe('links', () => {
  it('every anomaly and action opens its screen, a failed run none', () => {
    for (const kind of [...ANOMALIES, ...ACTIONS]) {
      const a = { kind, lease_id: 'l1', asset_id: 'a1', since: '2026-11-01', ref: 'lease/deposit-above-cap' } as Action
      const link = itemLink(a)
      if (kind === 'job_failed') expect(link).toBeNull()
      else expect(link, kind).toMatch(/^\//)
    }
    expect(itemLink({ kind: 'rent_call_missing', since: '2026-11-01' })).toBe('/billing/2026-11')
    expect(itemLink({ kind: 'payment_unmatched' })).toBe('/billing/payments?unmatched=1')
    // No lease, no lease link (never /leases/undefined).
    for (const kind of ['blocker', 'contract_generate', 'activate', 'deposit_settle', 'lease_warning'] as const) expect(itemLink({ kind }), kind).toBeNull()
    expect(itemLink({ kind: 'blocker', asset_id: 'a1', ref: 'lease/diagnostic-missing' })).toBeNull()
    expect(itemLink({ kind: 'lease_create', asset_id: 'a1' })).toBe('/leases/new?asset_id=a1')
    // The reletting steps open the asset's gallery and listing (tenure-api Q-144).
    expect(itemLink({ kind: 'photos', asset_id: 'a1' })).toBe('/assets/a1/photos')
    expect(itemLink({ kind: 'rent_check', asset_id: 'a1' })).toBe('/assets/a1/listing')
    expect(itemLink({ kind: 'listing', asset_id: 'a1' })).toBe('/assets/a1/listing')
    expect(itemLink({ kind: 'blocker', lease_id: 'l1', asset_id: 'a1', ref: 'lease/diagnostic-missing' })).toBe('/assets/a1/overview')
    expect(itemLink({ kind: 'blocker', lease_id: 'l1', ref: 'lease/owner-profile-incomplete' })).toBe('/settings/profile')
    expect(itemLink({ kind: 'lease_warning', lease_id: 'l1', ref: 'inventory/completion-pending' })).toBe('/leases/l1/inventories')
    expect(itemLink({ kind: 'lease_warning', lease_id: 'l1', ref: 'guarantee/surety-expired' })).toBe('/leases/l1/guarantees')
  })
  it('the recovery opens the one lease overdue, else the month', () => {
    const od = (l: string) => ({ kind: 'payment_overdue' as const, lease_id: l })
    expect(stepLink('recovery', '2026-11', [od('l1'), od('l1')])).toBe('/leases/l1/billing')
    expect(stepLink('recovery', '2026-11', [od('l1'), od('l2')])).toBe('/billing/2026-11')
    expect(stepLink('rent_calls', '2026-11', [])).toBe('/billing/2026-11')
    expect(stepLink('bank', '2026-11', [])).toBe('/bank')
  })
  it('each checklist item opens where it is done', () => {
    expect(setupLink({ key: 'profile' })).toBe('/settings/profile')
    expect(setupLink({ key: 'diagnostics', asset_id: 'a1' })).toBe('/assets/a1/overview')
    expect(setupLink({ key: 'contract', lease_id: 'l1' })).toBe('/leases/l1/contract')
    expect(setupLink({ key: 'ready', lease_id: 'l1', ref: 'lease/deposit-above-cap' })).toBe('/leases/l1/guarantees')
    expect(setupLink({ key: 'associates' })).toBe('/sci')
  })
})

describe('test findings (#119)', () => {
  it('a blocker names its diagnostic; the activation waits in words of its own', () => {
    expect(itemKey({ kind: 'blocker', ref: 'lease/diagnostic-missing', diagnostic: 'erp' }, fmt).params.what).toBe('lease/diagnostic-missing (ERP)')
    expect(itemKey({ kind: 'activate', severity: 'to_watch' }, fmt).key).toBe('overview.kind.activate.later')
    expect(itemKey({ kind: 'activate', severity: 'to_act' }, fmt).key).toBe('overview.kind.activate')
    for (const d of [dictionariesForTest.fr, dictionariesForTest.en]) for (const k of ['overview.kind.activate.later', 'next.dateWhat', 'home.runs.hour']) expect(d[k], k).toBeTruthy()
  })
})

describe('overdue per lease (Q-142, #125)', () => {
  it('names the number of rent calls an overdue item groups', () => {
    const k = itemKey({ kind: 'payment_overdue', amount_cents: 150000, days: 55, count: 2, lease_id: 'l1' }, fmt)
    expect(k.params).toEqual(expect.objectContaining({ count: 2, days: 55, amount: '1500 €' }))
    expect(dictionariesForTest.fr[k.key]).toContain('{count} échéance')
    expect(dictionariesForTest.en[k.key]).toContain('{count} rent call')
    expect(itemLink({ kind: 'payment_overdue', lease_id: 'l1' })).toBe('/leases/l1/billing')
  })
})
