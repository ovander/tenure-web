import { expect, test, type Page } from '@playwright/test'
import { watchCSP } from './csp'

// The findings of the v0.34.0 browser test (#119): the step cards at tablet
// width, a box's diagnostics, the payment dialog opened on a lease, a
// blocker that names its diagnostic, the closing activation, what the next
// date is, and an hourly run's period in words.

const owner = '00000000-0000-7000-8000-000000000001'
const shares = [{ owner_id: owner, bp: 10000 }]
const period = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'Europe/Paris' }).format(new Date()).slice(0, 7)
const base = {
  assets: [
    { id: 'a1', kind: 'apartment', address: '12 rue des Lilas, Lyon', version: 1, shares },
    { id: 'b1', kind: 'box', address: '99 rue du Test, Lyon', lot: 'B1', version: 1, shares },
  ],
  tenants: [{ id: 't1', names: ['Jeanne Martin'], version: 1 }],
  leases: [
    { id: 'l1', kind: 'unfurnished', state: 'active', asset_ids: ['a1'], tenants: [{ tenant_id: 't1' }], start_on: '2026-01-01', term_months: 36, rent_cents: 80000, provision_cents: 5000, due_day: 5, version: 2 },
    { id: 'l2', kind: 'box', state: 'draft', asset_ids: ['b1'], tenants: [{ tenant_id: 't1' }], start_on: '2099-01-01', term_months: 12, rent_cents: 5000, provision_cents: 0, due_day: 5, version: 1 },
  ],
}
async function mock(page: Page, state: Record<string, unknown> = {}): Promise<void> {
  await page.request.post('/__mock/reset')
  await page.request.post('/__mock/state', { data: { ...base, ...state } })
}
const steps = ['rent_calls', 'payments', 'receipts', 'bank', 'recovery'].map((key) => ({ key, state: key === 'receipts' ? 'waiting' : 'to_do', counts: { billable: 2, issued: 1, missing: 1, called_cents: 140000, received_cents: 85000, paid: 1, partly_paid: 0, unpaid: 1, late: 1, accounts: 1, unmatched: 1, stale: 0, in_arrears: 1, reminders_sent: 1, formal: 0 } }))

test('at tablet width each step card keeps its state tag inside', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 })
  await mock(page, { overviewMonth: { [period]: { up_to_date: false, steps, anomalies: [] } } })
  await page.goto('/')
  await expect(page.getByTestId('step')).toHaveCount(5)
  for (const card of await page.getByTestId('step').all()) {
    const c = await card.boundingBox()
    const tag = await card.getByTestId('step-state').boundingBox()
    expect(c && tag && tag.x >= c.x - 1 && tag.x + tag.width <= c.x + c.width + 1).toBe(true)
  }
  expect(await page.locator('html').evaluate((h) => h.scrollWidth <= h.clientWidth)).toBe(true)
})

test('a box has its diagnostics, with no kind proposed for it', async ({ page }) => {
  await mock(page)
  const violations = await watchCSP(page)
  await page.goto('/assets/b1/overview')
  await expect(page.getByTestId('diagnostics-section')).toBeVisible()
  await page.getByTestId('add-diagnostic').click()
  await expect(page.locator('#diag_kind')).not.toContainText('DPE')
  await page.locator('#diag_kind').click()
  await expect(page.getByRole('option', { name: 'DPE' })).toHaveCount(0)
  await expect(page.getByRole('option', { name: /ERP/ })).toHaveCount(1)
  expect(violations).toEqual([])
})

test('the payment dialog opened on a lease proposes what it owes and fits its window', async ({ page }) => {
  await mock(page, { billingDocs: [{ id: 'd1', kind: 'rent_call', lease_id: 'l1', period: '2026-11', number: 'AL-00000001-2026-0001', generation: 1, total_cents: 85000, document_id: 'f1', issued_at: '2026-11-01T05:00:00Z' }] })
  await page.goto('/leases/l1/billing')
  await page.getByTestId('add-payment').click()
  const dialog = page.getByTestId('payment-dialog')
  await expect(dialog).toContainText('Le bail doit 850,00')
  await expect(page.locator('#pay_amount input, input#pay_amount').first()).toHaveValue(/850/)
  const over = await dialog.evaluate((d) => [...d.querySelectorAll('*')].filter((e) => e.ownerDocument.defaultView?.getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().right > d.getBoundingClientRect().right + 1).map((e) => `${e.tagName}.${e.className}#${e.id} ${Math.round(e.getBoundingClientRect().right)}/${Math.round(d.getBoundingClientRect().right)}`))
  expect(over).toEqual([])
})

test('a draft names its diagnostic blocker and ends with its activation; the next date says what it is', async ({ page }) => {
  await mock(page, {
    overviewNext: {
      l2: { actions: [
        { kind: 'blocker', severity: 'to_act', lease_id: 'l2', asset_id: 'b1', ref: 'lease/diagnostic-missing', diagnostic: 'erp', since: '2026-11-28', days: 0 },
        { kind: 'activate', severity: 'to_watch', lease_id: 'l2', since: '2026-11-28', days: 0 }] },
      l1: { actions: [{ kind: 'payment_overdue', severity: 'to_act', lease_id: 'l1', asset_id: 'a1', amount_cents: 55000, since: '2026-11-01', days: 27 }],
        next_date: { on: '2027-10-31', kind: 'term_end' } },
    },
  })
  await page.goto('/leases/l2/overview')
  const card = page.getByTestId('next-step')
  await expect(card.getByTestId('overview-item').first()).toContainText('Un diagnostic obligatoire manque pour un bien du bail. (État des risques (ERP))')
  await card.getByTestId('next-more').click()
  await expect(card.getByTestId('overview-item').nth(1)).toContainText('Ensuite : activer le bail')
  await page.goto('/leases/l1/overview')
  await expect(page.getByTestId('next-step-date')).toHaveText(/Prochaine date : 31\/10\/2027 — .+/)
})

test('an hourly run reads as its day and hour', async ({ page }) => {
  await mock(page, { runs: [{ id: 'r1', job: 'billing.receipts', period: '2026-11-28-20', status: 'succeeded', started_at: '2026-11-28T19:00:00Z', finished_at: '2026-11-28T19:00:05Z' }] })
  await page.goto('/')
  await expect(page.getByTestId('run-period')).toHaveText('28/11/2026, 20 h')
})

test('a box diagnostic with no kind chosen is refused before it is sent', async ({ page }) => {
  await mock(page)
  await page.goto('/assets/b1/overview')
  await page.getByTestId('add-diagnostic').click()
  await page.getByTestId('diagnostic-dialog').getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByTestId('diagnostic-dialog')).toContainText('Choisissez le diagnostic.')
  const posted = ((await (await page.request.get('/__mock/requests')).json()) as { method: string; path: string }[]).filter((r) => r.method === 'POST' && r.path.endsWith('/diagnostics'))
  expect(posted).toHaveLength(0)
})

test('switching to a lease that owes nothing clears the amount proposed for the previous one', async ({ page }) => {
  const l3 = { id: 'l3', kind: 'box', state: 'active', asset_ids: ['b1'], tenants: [{ tenant_id: 't1' }], start_on: '2026-01-01', term_months: 12, rent_cents: 5000, provision_cents: 0, due_day: 5, version: 2 }
  await mock(page, { leases: [base.leases[0], l3], billingDocs: [{ id: 'd1', kind: 'rent_call', lease_id: 'l1', period: '2026-11', number: 'AL-00000001-2026-0001', generation: 1, total_cents: 85000, document_id: 'f1', issued_at: '2026-11-01T05:00:00Z' }] })
  await page.goto('/billing/payments')
  await page.getByTestId('add-payment').click()
  await page.locator('#pay_lease').click()
  await page.getByRole('option', { name: /12 rue des Lilas/ }).click()
  await expect(page.locator('input#pay_amount').first()).toHaveValue(/850/)
  await page.locator('#pay_lease').click()
  await page.getByRole('option', { name: /99 rue du Test/ }).click()
  await expect(page.locator('input#pay_amount').first()).toHaveValue('')
  // Focused but not changed, the amount still follows the lease chosen.
  await page.locator('#pay_lease').click()
  await page.getByRole('option', { name: /12 rue des Lilas/ }).click()
  await expect(page.locator('input#pay_amount').first()).toHaveValue(/850/)
  await page.locator('input#pay_amount').first().focus()
  await page.locator('#pay_lease').click()
  await page.getByRole('option', { name: /99 rue du Test/ }).click()
  await expect(page.locator('input#pay_amount').first()).toHaveValue('')
})

test('a next date of a kind the calendar does not name, or of none, shows the date alone', async ({ page }) => {
  await mock(page, { overviewNext: { l1: { actions: [], next_date: { on: '2027-03-01', kind: 'something_new' } }, a1: { actions: [], next_date: { on: '2027-04-01' } },
    b1: { actions: [], next_date: { on: '2027-05-01', kind: 'diagnostic_expiry' } } } })
  await page.goto('/assets/b1/overview')
  await expect(page.getByTestId('next-step-date')).toHaveText('Prochaine date : 01/05/2027')
  await page.goto('/leases/l1/overview')
  await expect(page.getByTestId('next-step-date')).toHaveText('Prochaine date : 01/03/2027')
  await page.goto('/assets/a1/overview')
  await expect(page.getByTestId('next-step-date')).toHaveText('Prochaine date : 01/04/2027')
})

// The retest of v0.34.1 (#121): a dialog never shifts sideways as the focus
// moves, the next date names its diagnostic, the asset's card reloads after a
// diagnostic is saved, a kind chosen clears its error.
async function noSideways(page: Page, dialog: ReturnType<Page['getByTestId']>): Promise<void> {
  const content = dialog.locator('.p-dialog-content')
  expect(await content.evaluate((c) => c.scrollLeft)).toBe(0)
  expect(await content.evaluate((c) => c.scrollWidth <= c.clientWidth + 1)).toBe(true)
}

test('the payment dialog does not shift as the focus moves through its fields', async ({ page }) => {
  await mock(page, { billingDocs: [{ id: 'd1', kind: 'rent_call', lease_id: 'l1', period: '2026-11', number: 'AL-00000001-2026-0001', generation: 1, total_cents: 85000, document_id: 'f1', issued_at: '2026-11-01T05:00:00Z' }] })
  await page.goto('/leases/l1/billing')
  await page.getByTestId('add-payment').click()
  const dialog = page.getByTestId('payment-dialog')
  await expect(dialog).toContainText('Le bail doit 850,00')
  await page.locator('input#pay_amount').first().click()
  await page.locator('#pay_reference').click()
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab')
  await noSideways(page, dialog)
})

test('the diagnostic dialog does not shift after an error, and a kind chosen clears it', async ({ page }) => {
  await mock(page)
  await page.goto('/assets/b1/overview')
  await page.getByTestId('add-diagnostic').click()
  const dialog = page.getByTestId('diagnostic-dialog')
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(dialog).toContainText('Choisissez le diagnostic.')
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab')
  await noSideways(page, dialog)
  // Tabbing through may have opened a date's calendar: close it first.
  await page.keyboard.press('Escape')
  if (!(await dialog.isVisible())) await page.getByTestId('add-diagnostic').click()
  if (!(await dialog.getByText('Choisissez le diagnostic.').isVisible())) await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await page.locator('#diag_kind').click()
  await page.getByRole('option', { name: /ERP/ }).click()
  await expect(dialog).not.toContainText('Choisissez le diagnostic.')
  await expect(dialog.getByTestId('diag-error')).toHaveCount(0)
})

test('the next date names its diagnostic, and the asset card reloads after a diagnostic is saved', async ({ page }) => {
  await mock(page, { overviewNext: { b1: { actions: [{ kind: 'diagnostic_missing', severity: 'to_act', asset_id: 'b1', ref: 'erp', diagnostic: 'erp', since: '2026-11-28', days: 0 }],
    next_date: { on: '2027-04-27', kind: 'diagnostic_expiry', ref: 'erp' } } } })
  await page.goto('/assets/b1/overview')
  await expect(page.getByTestId('next-step-date')).toHaveText(/Prochaine date : 27\/04\/2027 — .*État des risques \(ERP\)/)
  const asked = async () => ((await (await page.request.get('/__mock/requests')).json()) as { path: string; query?: string }[]).filter((r) => r.path === '/overview/next').length
  const before = await asked()
  await page.getByTestId('add-diagnostic').click()
  await page.locator('#diag_kind').click()
  await page.getByRole('option', { name: /ERP/ }).click()
  await page.locator('input#diag_done').fill('28/10/2026')
  await page.keyboard.press('Escape')
  await page.getByTestId('diagnostic-dialog').getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByTestId('diagnostic-dialog')).toBeHidden()
  await expect.poll(asked).toBeGreaterThan(before)
  // A cancelled dialog changes nothing: no reload.
  const after = await asked()
  await page.getByTestId('add-diagnostic').click()
  await page.getByTestId('diagnostic-dialog').getByRole('button', { name: 'Annuler' }).click()
  await expect(page.getByTestId('diagnostic-dialog')).toBeHidden()
  expect(await asked()).toBe(after)
})

test('a reload that fails after a diagnostic is saved says so above the steps last shown', async ({ page }) => {
  await mock(page, { overviewNext: { b1: { actions: [{ kind: 'lease_create', severity: 'to_act', asset_id: 'b1', since: '2026-11-28', days: 0 }] } } })
  await page.goto('/assets/b1/overview')
  await expect(page.getByTestId('next-step')).toBeVisible()
  await page.route('**/api/v1/overview/next**', (r) => r.fulfill({ status: 503, contentType: 'application/problem+json', body: '{"type":"http/unavailable","status":503,"title":"Indisponible."}' }))
  await page.getByTestId('add-diagnostic').click()
  await page.locator('#diag_kind').click()
  await page.getByRole('option', { name: /ERP/ }).click()
  await page.locator('input#diag_done').fill('28/10/2026')
  await page.keyboard.press('Escape')
  await page.getByTestId('diagnostic-dialog').getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByTestId('next-step-failed')).toBeVisible()
  await expect(page.getByTestId('next-step')).toBeVisible()
})

// The last runs list the latest run of each job: eleven hourly receipts do
// not push the night's failed candidate purge out of the home page (#193).
test('the last runs keep a daily job behind hourly ones', async ({ page }) => {
  const hourly = Array.from({ length: 11 }, (_, i) => ({ id: `h${i}`, job: 'billing.receipts', period: `2026-12-22-${String(21 - i).padStart(2, '0')}`,
    status: 'succeeded', started_at: `2026-12-22T${String(20 - i).padStart(2, '0')}:00:00Z`, finished_at: `2026-12-22T${String(20 - i).padStart(2, '0')}:00:05Z` }))
  await mock(page, { runs: [...hourly, { id: 'p1', job: 'candidates.purge', period: '2026-12-22', status: 'failed', started_at: '2026-12-22T02:30:00Z', finished_at: '2026-12-22T02:30:04Z' }] })
  await page.goto('/')
  const runs = page.getByTestId('runs')
  await expect(runs).toContainText('Purge des dossiers de candidats')
  await expect(runs.getByText('Quittances')).toHaveCount(1)
  const asked = ((await (await page.request.get('/__mock/requests')).json()) as { path: string; query?: string }[]).find((r) => r.path === '/jobs/runs')
  expect(new URLSearchParams(asked?.query).get('latest')).toBe('job')
})
