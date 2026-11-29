import { expect, test, type Page } from '@playwright/test'
import { watchCSP } from './csp'

// The deposit's receipt, a dated fact (tenure-api Q-143, #127): the deposit
// screen shows what the lease sets apart from what was received, and
// « Encaisser le dépôt » records it; the cockpit says a deposit is due.

const owner = '00000000-0000-7000-8000-000000000001'
const shares = [{ owner_id: owner, bp: 10000 }]
const period = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'Europe/Paris' }).format(new Date()).slice(0, 7)
async function mock(page: Page, state: Record<string, unknown> = {}): Promise<void> {
  await page.request.post('/__mock/reset')
  await page.request.post('/__mock/state', { data: {
    assets: [{ id: 'a1', kind: 'apartment', address: '4 rue C, Lyon', version: 1, shares }],
    tenants: [{ id: 't1', names: ['Paul Essai'], version: 1 }],
    leases: [{ id: 'l1', kind: 'unfurnished', state: 'active', asset_ids: ['a1'], tenants: [{ tenant_id: 't1' }], start_on: '2026-10-01', term_months: 36, rent_cents: 70000, provision_cents: 0, deposit_cents: 70000, due_day: 5, version: 2 }],
    guarantees: [{ id: 'g1', lease_id: 'l1', kind: 'deposit', amount_cents: 70000, status: 'held', version: 1 }],
    ...state,
  } })
}
const requests = async (page: Page) => (await (await page.request.get('/__mock/requests')).json()) as { method: string; path: string; body?: Record<string, unknown>; ifMatch?: string }[]

test('a deposit not received says so, and « Encaisser le dépôt » dates its receipt', async ({ page }) => {
  await mock(page)
  const violations = await watchCSP(page)
  await page.goto('/leases/l1/deposit')
  await expect(page.getByTestId('deposit-held')).toHaveText(/700,00\s€/)
  await expect(page.getByTestId('deposit-summary')).toContainText('Dépôt prévu au bail')
  await expect(page.getByTestId('deposit-summary')).not.toContainText('versé le')
  await expect(page.getByTestId('deposit-not-received')).toHaveText('Pas encore encaissé')
  await page.getByTestId('deposit-receive').click()
  const dialog = page.getByTestId('guarantee-dialog')
  await expect(dialog).toBeVisible()
  await page.locator('#g_received').fill('03/10/2026')
  await page.locator('#g_received').press('Tab')
  await page.locator('#g_method').click()
  await page.getByRole('option', { name: 'Virement' }).click()
  await dialog.getByTestId('save-guarantee').click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('deposit-received')).toHaveText(/700,00\s€ versé le 03\/10\/2026/)
  await expect(page.getByTestId('deposit-not-received')).toHaveCount(0)
  await expect(page.getByTestId('deposit-receive')).toHaveCount(0)
  const put = (await requests(page)).filter((r) => r.method === 'PUT' && r.path.endsWith('/guarantees/g1'))
  expect(put).toHaveLength(1)
  expect(put[0]?.ifMatch).toBe('W/"1"')
  expect(put[0]?.body).toMatchObject({ kind: 'deposit', amount_cents: 70000, received_on: '2026-10-03', received_method: 'transfer' })
  expect(violations).toEqual([])
})

test('the guarantees list shows when the deposit was received', async ({ page }) => {
  await mock(page, { guarantees: [{ id: 'g1', lease_id: 'l1', kind: 'deposit', amount_cents: 70000, status: 'held', received_on: '2026-10-03', received_method: 'cheque', version: 2 }] })
  await page.goto('/leases/l1/guarantees')
  await expect(page.getByTestId('guarantee-received')).toHaveText('encaissé le 03/10/2026')
})

test('the cockpit lists a deposit not received and opens the lease\'s deposit tab', async ({ page }) => {
  await mock(page, { overviewMonth: { [period]: { up_to_date: false, anomalies: [
    { kind: 'deposit_not_received', severity: 'to_act', lease_id: 'l1', asset_id: 'a1', amount_cents: 70000, since: '2026-10-01', days: 59 },
  ] } } })
  await page.goto('/')
  const item = page.getByTestId('overview-item').filter({ hasText: 'dépôt de garantie non encaissé' })
  await expect(item).toHaveCount(1)
  await expect(item).toContainText(/700,00\s€ à recevoir/)
  // The deposit tab shows what was received and offers « Encaisser le dépôt ».
  await expect(item.getByRole('link').first()).toHaveAttribute('href', '/leases/l1/deposit')
})

test('a deposit recorded before its receipt was dated reads as received (Graphify, #128)', async ({ page }) => {
  await mock(page, { guarantees: [{ id: 'g1', lease_id: 'l1', kind: 'deposit', amount_cents: 70000, status: 'held', received_legacy: true, version: 1 }] })
  await page.goto('/leases/l1/deposit')
  await expect(page.getByTestId('deposit-received')).toHaveText(/700,00\s€ versé le 01\/10\/2026/)
  await expect(page.getByTestId('deposit-not-received')).toHaveCount(0)
  await expect(page.getByTestId('deposit-receive')).toHaveCount(0)
})

test('a failed read of the guarantees says so rather than open nothing (Graphify, #128)', async ({ page }) => {
  await mock(page)
  await page.route('**/api/v1/leases/l1/guarantees', (r) => r.fulfill({ status: 500, contentType: 'application/problem+json', body: '{"status":500,"title":"Erreur du serveur."}' }))
  await page.goto('/leases/l1/deposit')
  await page.getByTestId('deposit-receive').click()
  await expect(page.getByTestId('deposit-error')).toContainText('Erreur du serveur.')
  await expect(page.getByTestId('guarantee-dialog')).toHaveCount(0)
})

test('a settled deposit offers no receipt to record (Graphify, #128)', async ({ page }) => {
  await mock(page, { deposits: { l1: { deductions: [], grid_id: undefined, statements: [
    { kind: 'initial', settled_on: '2026-11-20', deadline: '2027-01-20', deposit_cents: 0, lines: [], deductions_cents: 0, arrears_cents: 0, holdback_cents: 0,
      regularisation_cents: 0, balance_cents: 0, penalty_months: 0, penalty_cents: 0, total_cents: 0, new_address_given: true, document_id: 'd1' },
  ] } } })
  await page.goto('/leases/l1/deposit')
  await expect(page.getByTestId('deposit-summary')).toBeVisible()
  await expect(page.getByTestId('deposit-receive')).toHaveCount(0)
})

test('a receipt saved whose reload fails says so (carried from #128)', async ({ page }) => {
  await mock(page)
  await page.goto('/leases/l1/deposit')
  await expect(page.getByTestId('deposit-not-received')).toBeVisible()
  await page.getByTestId('deposit-receive').click()
  await expect(page.getByTestId('guarantee-dialog')).toBeVisible()
  await page.locator('#g_received').fill('03/10/2026')
  await page.locator('#g_received').press('Tab')
  await page.locator('#g_method').click()
  await page.getByRole('option', { name: 'Virement' }).click()
  // From now on the deposit cannot be read.
  await page.route('**/api/v1/leases/l1/deposit', (r) => r.fulfill({ status: 500, contentType: 'application/problem+json', body: '{"status":500,"title":"Erreur du serveur."}' }))
  await page.getByTestId('save-guarantee').click()
  await expect(page.getByTestId('guarantee-dialog')).toBeHidden()
  await expect(page.getByTestId('deposit-error')).toContainText('Erreur du serveur.')
})
