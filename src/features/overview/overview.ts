// The month cockpit, getting started and the next steps (RENT-FE-001 §4b and
// §4c; tenure-api Q-139, Q-140; Q-W46). The API applies every rule; this
// module only names what it serves and says where each thing is done. Pure
// helpers are exported for the tests.
import { api } from '@/api/client'
import type { Schemas } from '@/api/types'
import type { Key } from '@/i18n'

export type MonthView = Schemas['overview.View']
export type StepView = Schemas['overview.StepView']
export type Anomaly = Schemas['overview.Anomaly']
export type Action = Schemas['overview.Action']
export type SetupView = Schemas['overview.SetupView']
export type SetupItem = Schemas['overview.Item']
export type NextView = Schemas['overview.NextView']

export async function getMonth(period?: string): Promise<MonthView> {
  return (await api.get<MonthView>('/overview/month', { query: period ? { period } : {} })).data
}

export async function getSetup(): Promise<SetupView> {
  return (await api.get<SetupView>('/overview/setup')).data
}

export async function getNext(q: { lease_id: string } | { asset_id: string }): Promise<NextView> {
  return (await api.get<NextView>('/overview/next', { query: q })).data
}

// PERIOD is a month as the API takes it.
export const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/

// shiftPeriod moves a YYYY-MM period by n months.
export function shiftPeriod(p: string, n: number): string {
  const [y = 0, m = 1] = p.split('-').map(Number)
  const total = y * 12 + (m - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

// The blocker and warning types tenure names (its lease rules); their words
// are tenure's own titles, under blocker.<type>. An unknown type reads as a
// generic blocker rather than as its code.
const BLOCKERS = new Set([
  'guarantee/cover-incomplete', 'guarantee/document-invalid', 'guarantee/guarantor-incomplete', 'guarantee/no-document-for-kind', 'guarantee/surety-expired',
  'guarantee/surety-with-insurance', 'guarantee/visale-with-surety', 'inventory/completion-pending', 'inventory/exit-without-entry',
  'lease/box-deposit-high', 'lease/clause-not-vetted', 'lease/contract-missing', 'lease/contract-not-signed', 'lease/deposit-above-cap',
  'lease/deposit-not-allowed', 'lease/diagnostic-expired', 'lease/diagnostic-missing', 'lease/dpe-class-forbidden', 'lease/dpe-class-missing',
  'lease/entry-inventory-missing', 'lease/mobility-reason-missing', 'lease/mobility-reason-unknown', 'lease/mobility-term',
  'lease/owner-profile-incomplete',
])

export function blockerKey(type: string | undefined): Key {
  return (type && BLOCKERS.has(type) ? `blocker.${type}` : 'blocker.unknown') as Key
}

// severityKey is a severity's words: it is never told by a colour alone.
export function severityKey(s: string | undefined): Key {
  return `overview.severity.${s === 'blocking' || s === 'to_watch' ? s : 'to_act'}` as Key
}

// stepLink is where a step is done (RENT-FE-001 §4b). The recovery opens the
// lease's billing tab when one lease is overdue, else the month's billing.
export function stepLink(key: string | undefined, period: string, anomalies: Anomaly[]): string {
  switch (key) {
    case 'payments':
      return '/billing/payments'
    case 'bank':
      return '/bank'
    case 'recovery': {
      const leases = [...new Set(anomalies.filter((a) => a.kind === 'payment_overdue' && a.lease_id).map((a) => a.lease_id))]
      return leases.length === 1 ? `/leases/${leases[0]}/billing` : `/billing/${period}`
    }
    default:
      return `/billing/${period}`
  }
}

// blockerLink is where a blocker of a lease is cleared.
export function blockerLink(type: string | undefined, leaseId: string | undefined, assetId: string | undefined): string {
  const lease = `/leases/${leaseId}`
  const t = type ?? ''
  if (t.startsWith('lease/diagnostic') || t.startsWith('lease/dpe')) return assetId ? `/assets/${assetId}/overview` : `${lease}/contract`
  if (t === 'lease/owner-profile-incomplete') return '/settings/profile'
  if (t.startsWith('guarantee/') || t.startsWith('lease/deposit') || t === 'lease/box-deposit-high') return `${lease}/guarantees`
  if (t.startsWith('inventory/') || t === 'lease/entry-inventory-missing') return `${lease}/inventories`
  if (t.startsWith('lease/mobility') || t === 'lease/clause-not-vetted') return `${lease}/edit`
  return `${lease}/contract`
}

const LEASE_KINDS = new Set(['payment_overdue', 'receipt_missing', 'irl_revision_due', 'activate', 'close', 'inventory_missing', 'exit_inventory',
  'deposit_deadline', 'deposit_settle', 'deposit_not_received', 'lease_blocked', 'lease_warning', 'blocker', 'contract_generate', 'contract_upload'])

// itemLink is where an anomaly or a next step is dealt with; null for what
// has no screen of its own (a failed job run, listed below the cockpit).
export function itemLink(a: Anomaly | Action): string | null {
  const lease = `/leases/${a.lease_id}`
  // A kind dealt with on its lease has no link without one.
  if (!a.lease_id && LEASE_KINDS.has(a.kind ?? '')) return null
  switch (a.kind) {
    case 'rent_call_missing':
      return `/billing/${(a.since ?? '').slice(0, 7)}`
    case 'job_failed':
      return null
    case 'payment_overdue':
    case 'receipt_missing':
      return `${lease}/billing`
    case 'payment_unmatched':
      return '/billing/payments?unmatched=1'
    case 'bank_line_stale':
      return '/bank'
    case 'irl_revision_due':
    case 'activate':
    case 'close':
      return `${lease}/overview`
    case 'regularisation_due':
      return `/assets/${a.asset_id}/charges`
    case 'inventory_missing':
    case 'exit_inventory':
      return `${lease}/inventories`
    case 'diagnostic_expiring':
    case 'diagnostic_missing':
      return `/assets/${a.asset_id}/overview`
    case 'deposit_deadline':
    case 'deposit_settle':
    // The deposit tab shows what was received and offers « Encaisser le dépôt ».
    case 'deposit_not_received':
      return `${lease}/deposit`
    case 'lease_blocked':
    case 'lease_warning':
    case 'blocker':
      return blockerLink(a.ref, a.lease_id, a.asset_id)
    case 'contract_generate':
    case 'contract_upload':
      return `${lease}/contract`
    case 'lease_create':
      return `/leases/new?asset_id=${a.asset_id}`
    case 'layout':
      return `/assets/${a.asset_id}/layout`
    // The reletting steps of a vacant asset (tenure-api RENT-SPEC-023, Q-144).
    case 'photos':
      return `/assets/${a.asset_id}/photos`
    case 'rent_check':
    case 'listing':
      return `/assets/${a.asset_id}/listing`
    default:
      return null
  }
}

// itemKey is an anomaly's or a next step's words and their parameters (the
// subject, the amount, the days, the blocker or the diagnostic).
export function itemKey(
  a: Anomaly | Action,
  f: { subject: string; money: (c: number) => string; diag: (k: string) => string; job: (j: string) => string; blocker: (t: string) => string },
): { key: Key; params: Record<string, string | number> } {
  const days = Math.abs(a.days ?? 0)
  // count: the rent calls a lease's overdue item groups (tenure-api Q-142).
  const params: Record<string, string | number> = { subject: f.subject, amount: f.money(a.amount_cents ?? 0), days, count: a.count ?? 1 }
  switch (a.kind) {
    case 'job_failed':
      params.job = f.job(a.ref ?? '')
      break
    case 'diagnostic_expiring':
    case 'diagnostic_missing':
      params.what = f.diag(a.ref ?? '')
      break
    case 'regularisation_due':
      params.year = a.ref ?? ''
      break
    case 'lease_blocked':
    case 'lease_warning':
    case 'blocker':
      params.what = f.blocker(a.ref ?? '')
      if (a.diagnostic) params.what = `${params.what} (${f.diag(a.diagnostic)})`
      break
  }
  let key = `overview.kind.${a.kind}`
  // The activation closes a draft's steps: « then » while something blocks it.
  if (a.kind === 'activate' && a.severity === 'to_watch') key += '.later'
  // A day still to come reads « dans N jours », a past one « depuis N jours ».
  if ((a.kind === 'diagnostic_expiring' || a.kind === 'deposit_deadline' || a.kind === 'exit_inventory' || a.kind === 'deposit_settle') && (a.days ?? 0) < 0) key += '.ahead'
  return { key: key as Key, params }
}

// setupLink is where a getting-started item is done (RENT-FE-001 §4c).
export function setupLink(it: SetupItem): string {
  const lease = it.lease_id ? `/leases/${it.lease_id}` : ''
  switch (it.key) {
    case 'profile':
      return '/settings/profile'
    case 'asset':
      return '/assets/new'
    case 'diagnostics':
      return it.asset_id ? `/assets/${it.asset_id}/overview` : '/assets'
    case 'lease':
      return '/leases/new'
    case 'ready':
      return lease ? blockerLink(it.ref, it.lease_id, it.asset_id) : '/assets'
    case 'contract':
      return lease ? `${lease}/contract` : '/assets'
    case 'entry_inventory':
      return lease ? `${lease}/inventories` : '/assets'
    case 'activation':
      return lease ? `${lease}/overview` : '/assets'
    case 'associates':
      return '/sci'
    case 'bank':
      return '/bank'
    default:
      return `/billing`
  }
}

// HIDE_KEY is where « Masquer » keeps, for this tab's session only, that the
// checklist is hidden for an owner scope: a per-tab convenience, since
// nothing durable is kept in the browser (Q-W46).
export const HIDE_KEY = 'tenure.setup.hidden.'

export function setupHidden(owner: string | undefined): boolean {
  try {
    return !!owner && sessionStorage.getItem(HIDE_KEY + owner) === '1'
  } catch {
    return false
  }
}

export function setSetupHidden(owner: string | undefined, hidden: boolean): void {
  if (!owner) return
  try {
    if (hidden) sessionStorage.setItem(HIDE_KEY + owner, '1')
    else sessionStorage.removeItem(HIDE_KEY + owner)
  } catch {
    // Storage may be unavailable (a private window): the checklist stays.
  }
}
