import { expect, test, type Page } from '@playwright/test'
import { watchCSP } from './csp'

// S01 as the month cockpit under tenure's CSP (RENT-FE-001 §4b and §4c,
// tenure-api Q-139 and Q-140, Q-W46): the five steps with their states and
// actions, the anomalies by severity in words, « {mois} est à jour », the
// period in the URL, « Bien démarrer » for an owner, a read role's cockpit,
// the « Prochaine étape » cards of the hubs, and the lease hub's activity.

const owner = '00000000-0000-7000-8000-000000000001'
const period = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'Europe/Paris' }).format(new Date()).slice(0, 7)
const shift = (p: string, n: number) => {
  const [y = 0, m = 1] = p.split('-').map(Number)
  const t = y * 12 + m - 1 + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}
type Req = { method: string; path: string; query?: string }
const requests = async (page: Page): Promise<Req[]> => (await page.request.get('/__mock/requests')).json()

async function mock(page: Page, state: Record<string, unknown> = {}): Promise<void> {
  await page.request.post('/__mock/reset')
  await page.request.post('/__mock/state', { data: state })
}

const portfolio = {
  assets: [
    { id: 'a1', kind: 'apartment', address: '12 rue des Lilas, Lyon', version: 1, shares: [{ owner_id: owner, bp: 10000 }] },
    { id: 'a2', kind: 'house', address: '3 chemin Vert, Nîmes', version: 1, shares: [{ owner_id: owner, bp: 10000 }] },
  ],
  tenants: [{ id: 't1', names: ['Jeanne Martin'], version: 1 }, { id: 't2', names: ['Paul Durand'], version: 1 }],
  leases: [
    { id: 'l1', kind: 'unfurnished', state: 'active', asset_ids: ['a1'], tenants: [{ tenant_id: 't1' }], start_on: '2026-01-01', term_months: 36, rent_cents: 80000, provision_cents: 5000, due_day: 5, irl_ref_quarter: '2025-Q4', revision_month: 1, version: 2 },
    { id: 'l2', kind: 'unfurnished', state: 'draft', asset_ids: ['a2'], tenants: [{ tenant_id: 't2' }], start_on: '2099-01-01', term_months: 36, rent_cents: 90000, provision_cents: 0, due_day: 5, version: 1 },
  ],
}

// A month in progress, as tenure-api serves it.
const inProgress = {
  period,
  up_to_date: false,
  steps: [
    { key: 'rent_calls', state: 'done', counts: { billable: 1, issued: 1, missing: 0 } },
    { key: 'payments', state: 'to_do', counts: { called_cents: 85000, received_cents: 0, paid: 0, partly_paid: 0, unpaid: 1, late: 1 } },
    { key: 'receipts', state: 'waiting', counts: { paid: 0, issued: 0, missing: 0 } },
    { key: 'bank', state: 'nothing', counts: { accounts: 0 } },
    { key: 'recovery', state: 'to_do', counts: { in_arrears: 1, reminders_sent: 1, formal: 0, due: 1 } },
  ],
  anomalies: [
    { kind: 'job_failed', severity: 'blocking', ref: 'billing.receipts', since: '2026-11-27', days: 1 },
    { kind: 'payment_overdue', severity: 'to_act', lease_id: 'l1', asset_id: 'a1', document_id: 'b0', amount_cents: 85000, since: '2026-11-05', days: 23 },
    { kind: 'lease_blocked', severity: 'to_act', lease_id: 'l2', asset_id: 'a2', ref: 'lease/deposit-above-cap', since: '2026-12-10', days: -12 },
    { kind: 'payment_unmatched', severity: 'to_act', lease_id: 'l1', asset_id: 'a1', ref: 'p1', amount_cents: 30000, since: '2026-11-04', days: 24 },
    { kind: 'diagnostic_expiring', severity: 'to_watch', asset_id: 'a1', ref: 'dpe', since: '2026-12-20', days: -22 },
  ],
}

const done = (key: string) => ({ key, state: 'done', counts: {} })

test('the cockpit shows the five steps, each with its state, counts and action', async ({ page }) => {
  await mock(page, { ...portfolio, overviewMonth: { [period]: inProgress } })
  const violations = await watchCSP(page)
  await page.goto('/')
  const steps = page.getByTestId('step')
  await expect(steps).toHaveCount(5)
  expect(await steps.evaluateAll((els) => els.map((e) => `${e.getAttribute('data-key')}:${e.getAttribute('data-state')}`))).toEqual([
    'rent_calls:done', 'payments:to_do', 'receipts:waiting', 'bank:nothing', 'recovery:to_do'])
  await expect(steps.nth(0)).toContainText('1. Appels de loyer')
  await expect(steps.nth(0).getByTestId('step-state')).toHaveText('Fait')
  await expect(steps.nth(1).getByTestId('step-state')).toHaveText('À faire')
  await expect(steps.nth(2).getByTestId('step-state')).toHaveText('En attente')
  await expect(steps.nth(3).getByTestId('step-state')).toHaveText('Rien à faire')
  await expect(steps.nth(1).getByTestId('step-counts')).toContainText('850,00')
  await expect(steps.nth(1).getByTestId('step-counts')).toContainText('1 en retard')
  // Nothing to do has no action; the others open their screen.
  await expect(steps.nth(3).getByTestId('step-action')).toHaveCount(0)
  await expect(page.getByTestId('up-to-date')).toHaveCount(0)
  await steps.nth(1).getByTestId('step-action').click()
  await expect(page).toHaveURL(/\/billing\/payments$/)
  await page.goBack()
  // One lease overdue: the recovery opens its billing tab.
  await page.getByTestId('step').nth(4).getByTestId('step-action').click()
  await expect(page).toHaveURL(/\/leases\/l1\/billing$/)
  expect(violations).toEqual([])
})

test('the anomalies come by severity, each in words and with its link', async ({ page }) => {
  await mock(page, { ...portfolio, overviewMonth: { [period]: inProgress } })
  await page.goto('/')
  const items = page.getByTestId('anomalies').getByTestId('overview-item')
  await expect(items).toHaveCount(5)
  expect(await items.evaluateAll((els) => els.map((e) => e.getAttribute('data-severity')))).toEqual(['blocking', 'to_act', 'to_act', 'to_act', 'to_watch'])
  await expect(items.nth(0).getByTestId('severity')).toHaveText('Bloquant')
  await expect(items.nth(1).getByTestId('severity')).toHaveText('À traiter')
  await expect(items.nth(4).getByTestId('severity')).toHaveText('À surveiller')
  await expect(items.nth(0)).toContainText('« Quittances » a échoué')
  await expect(items.nth(0).getByTestId('item-link')).toHaveCount(0)
  await expect(items.nth(1)).toContainText('Jeanne Martin — 12 rue des Lilas, Lyon : 850,00 € en retard sur 1 échéance(s), depuis 23 jour(s)')
  await expect(items.nth(2)).toContainText('Paul Durand — 3 chemin Vert, Nîmes : le bail en brouillon est bloqué — Le dépôt de garantie dépasse le plafond légal')
  await expect(items.nth(3)).toContainText('un paiement de 300,00 € n’est affecté à aucun appel de loyer')
  await expect(items.nth(4)).toContainText('DPE expire dans 22 jour(s)')
  await items.nth(2).getByTestId('item-link').click()
  await expect(page).toHaveURL(/\/leases\/l2\/guarantees$/)
  await page.goBack()
  await page.getByTestId('anomalies').getByTestId('overview-item').nth(3).getByTestId('item-link').click()
  await expect(page).toHaveURL(/\/billing\/payments\?unmatched=1$/)
})

test('a month done says it is up to date, with no anomaly', async ({ page }) => {
  await mock(page, { ...portfolio, overviewMonth: { [period]: { up_to_date: true, steps: ['rent_calls', 'payments', 'receipts', 'recovery'].map(done).concat([{ key: 'bank', state: 'nothing', counts: {} }]), anomalies: [] } } })
  await page.goto('/')
  await expect(page.getByTestId('up-to-date')).toContainText('est à jour')
  await expect(page.getByTestId('anomalies-none')).toBeVisible()
})

test('the period is in the URL, the arrows move it and a link opens a month', async ({ page }) => {
  const prev = shift(period, -1)
  await mock(page, { ...portfolio, overviewMonth: { [prev]: { up_to_date: false, steps: [{ key: 'rent_calls', state: 'to_do', counts: { billable: 1, issued: 0, missing: 1 } }], anomalies: [] } } })
  await page.goto('/')
  await page.getByTestId('period-prev').click()
  await expect(page).toHaveURL(new RegExp(`\\?period=${prev}$`))
  await expect(page.getByTestId('step').first()).toHaveAttribute('data-state', 'to_do')
  await page.getByTestId('period-next').click()
  await expect(page).toHaveURL(new RegExp(`\\?period=${period}$`))
  await page.goto(`/?period=${prev}`)
  await expect(page.getByTestId('step').first()).toHaveAttribute('data-state', 'to_do')
  const asked = (await requests(page)).filter((r) => r.path === '/overview/month').map((r) => r.query)
  expect(asked).toContain(`?period=${prev}`)
  expect(asked).toContain(`?period=${period}`)
  // A malformed period is today's month.
  await page.goto('/?period=2026-13')
  await expect(page.getByTestId('step')).toHaveCount(5)
})

test('an owner setting up sees « Bien démarrer », hides it for the tab, and can show it again', async ({ page }) => {
  const setup = { done: 3, required: 9, complete: false, items: [
    { key: 'profile', done: true }, { key: 'asset', done: true }, { key: 'diagnostics', done: false, asset_id: 'a2', ref: 'lease/diagnostic-missing', diagnostic: 'dpe' },
    { key: 'lease', done: true }, { key: 'ready', done: false, lease_id: 'l2', asset_id: 'a2', ref: 'lease/deposit-above-cap' },
    { key: 'contract', done: false, lease_id: 'l2' }, { key: 'entry_inventory', done: false }, { key: 'activation', done: false, lease_id: 'l2' },
    { key: 'rent_call', done: false }, { key: 'bank', done: false, optional: true }] }
  await mock(page, { ...portfolio, overviewSetup: setup })
  const violations = await watchCSP(page)
  await page.goto('/')
  const box = page.getByTestId('setup')
  await expect(box).toContainText('Bien démarrer')
  await expect(page.getByTestId('setup-progress')).toHaveText('3 sur 9')
  await expect(page.getByTestId('setup-item')).toHaveCount(10)
  await expect(page.locator('[data-test="setup-item"][data-key="bank"]')).toContainText('facultatif')
  await expect(page.locator('[data-test="setup-item"][data-key="profile"] [data-test="setup-link"]')).toHaveCount(0)
  await page.locator('[data-test="setup-item"][data-key="ready"] [data-test="setup-link"]').click()
  await expect(page).toHaveURL(/\/leases\/l2\/guarantees$/)
  await page.goBack()
  await page.locator('[data-test="setup-item"][data-key="diagnostics"] [data-test="setup-link"]').click()
  await expect(page).toHaveURL(/\/assets\/a2\/overview$/)
  await page.goBack()
  await page.getByTestId('setup-hide').click()
  await expect(page.getByTestId('setup')).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('setup')).toHaveCount(0)
  await page.getByTestId('setup-show').click()
  await expect(page.getByTestId('setup')).toBeVisible()
  expect(violations).toEqual([])
})

test('a complete setup shows no checklist', async ({ page }) => {
  await mock(page, { ...portfolio })
  await page.goto('/')
  await expect(page.getByTestId('cockpit')).toBeVisible()
  await expect(page.getByTestId('setup')).toHaveCount(0)
  await expect(page.getByTestId('setup-show')).toHaveCount(0)
})

test('a read role sees the same cockpit, no checklist, and the leases’ own dates', async ({ page }) => {
  await mock(page, {
    ...portfolio, role: 'accountant', calendar: [], overviewMonth: { [period]: inProgress },
    events: [
      { id: 1, action: 'lease.activate', entity_type: 'lease', entity_id: 'l1', actor_sub: 'sub-test', occurred_at: '2026-01-02T09:00:00Z', before: { state: 'draft', version: 1 }, after: { state: 'active', version: 2 } },
      // The lease's contract and guarantee, audited under their own entities (#147).
      { id: 2, action: 'lease.contract', entity_type: 'lease_document', entity_id: 'd1', actor_sub: 'sub-test', occurred_at: '2026-01-01T09:00:00Z', after: { lease_id: 'l1', number: 'CT-TEST-1' } },
      { id: 3, action: 'lease.contract', entity_type: 'lease_document', entity_id: 'd2', actor_sub: 'sub-test', occurred_at: '2026-01-01T09:00:00Z', after: { lease_id: 'l2', number: 'CT-TEST-2' } },
    ],
  })
  const violations = await watchCSP(page)
  await page.goto('/')
  await expect(page.getByTestId('anomalies').getByTestId('overview-item')).toHaveCount(5)
  await expect(page.getByTestId('setup')).toHaveCount(0)
  expect((await requests(page)).filter((r) => r.path === '/overview/setup')).toHaveLength(0)
  await expect(page.getByTestId('next-date')).toContainText(['Révision IRL possible en janvier', 'Fin de la période du bail'])
  await page.goto('/leases/l1/overview')
  await page.getByTestId('tab-activity').click()
  await expect(page).toHaveURL(/\/leases\/l1\/activity$/)
  await expect(page.getByTestId('activity')).toContainText('Bail activé')
  await expect(page.getByTestId('activity')).toContainText('Contrat généré')
  await expect(page.getByTestId('activity')).not.toContainText('CT-TEST-2')
  expect((await requests(page)).some((r) => r.path === '/audit/events' && /[?&]lease_id=l1(&|$)/.test(r.query ?? ''))).toBe(true)
  expect(violations).toEqual([])
})

test('the lease and asset overviews show their next step, the others on demand', async ({ page }) => {
  await mock(page, {
    ...portfolio,
    overviewNext: {
      l2: { actions: [
        { kind: 'blocker', severity: 'to_act', lease_id: 'l2', asset_id: 'a2', ref: 'lease/deposit-above-cap', since: '2026-11-28', days: 0 },
        { kind: 'contract_generate', severity: 'to_act', lease_id: 'l2', ref: 'lease/contract-missing', since: '2026-11-28', days: 0 },
        { kind: 'blocker', severity: 'to_act', lease_id: 'l2', ref: 'lease/entry-inventory-missing', since: '2026-11-28', days: 0 }] },
      a1: { actions: [], next_date: { on: '2027-01-01', kind: 'insurance_certificate' } },
      a2: { actions: [{ kind: 'lease_create', severity: 'to_act', asset_id: 'a2', since: '2026-11-28', days: 0 }] },
    },
  })
  const violations = await watchCSP(page)
  await page.goto('/leases/l2/overview')
  const card = page.getByTestId('next-step')
  await expect(card.getByTestId('overview-item')).toHaveCount(1)
  await expect(card).toContainText('Le dépôt de garantie dépasse le plafond légal')
  await card.getByTestId('next-more').click()
  await expect(card.getByTestId('overview-item')).toHaveCount(3)
  await expect(card).toContainText('Générer le contrat.')
  await card.getByTestId('overview-item').nth(1).getByTestId('item-link').click()
  await expect(page).toHaveURL(/\/leases\/l2\/contract$/)
  await page.goto('/assets/a1/overview')
  await expect(page.getByTestId('next-step-none')).toHaveText('Rien à faire sur ce bien.')
  await expect(page.getByTestId('next-step-date')).toContainText('01/01/2027')
  await page.goto('/assets/a2/overview')
  await page.getByTestId('next-step').getByTestId('item-link').click()
  await expect(page).toHaveURL(/\/leases\/new\?asset_id=a2$/)
  expect(violations).toEqual([])
})

test('a month that fails to load says so, and a retry or another month clears it', async ({ page }) => {
  await mock(page, { ...portfolio, overviewMonth: { [period]: inProgress } })
  await page.route('**/api/v1/overview/month**', (r) => r.fulfill({ status: 503, contentType: 'application/problem+json', body: '{"type":"http/unavailable","status":503,"title":"Indisponible."}' }))
  await page.goto('/')
  await expect(page.getByTestId('cockpit-failed')).toBeVisible()
  await expect(page.getByTestId('cockpit-loading')).toHaveCount(0)
  await page.unroute('**/api/v1/overview/month**')
  await page.getByTestId('cockpit-retry').click()
  await expect(page.getByTestId('cockpit-failed')).toHaveCount(0)
  await expect(page.getByTestId('step')).toHaveCount(5)
})

test('a next step that fails to load says so instead of vanishing', async ({ page }) => {
  await mock(page, portfolio)
  await page.route('**/api/v1/overview/next**', (r) => r.fulfill({ status: 500, contentType: 'application/problem+json', body: '{"type":"http/internal","status":500,"title":"Erreur interne."}' }))
  await page.goto('/leases/l1/overview')
  await expect(page.getByTestId('next-step-failed')).toBeVisible()
})
