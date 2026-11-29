import { expect, test, type Page } from '@playwright/test'
import { watchCSP } from './csp'

// Overdue rent is one item per lease (tenure-api Q-142, #125): the cockpit,
// the lease and the asset cards name the total and the rent calls it groups.

const owner = '00000000-0000-7000-8000-000000000001'
const shares = [{ owner_id: owner, bp: 10000 }]
const period = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'Europe/Paris' }).format(new Date()).slice(0, 7)
const overdue = { kind: 'payment_overdue', severity: 'to_act', lease_id: 'l1', asset_id: 'a1', amount_cents: 150000, count: 2, since: '2026-10-05', days: 55 }
async function mock(page: Page, state: Record<string, unknown> = {}): Promise<void> {
  await page.request.post('/__mock/reset')
  await page.request.post('/__mock/state', { data: {
    assets: [
      { id: 'a1', kind: 'apartment', address: '4 rue C, Lyon', version: 1, shares },
      { id: 'b1', kind: 'box', address: '4 rue C, Lyon', lot: 'B', version: 1, shares },
    ],
    tenants: [{ id: 't1', names: ['Paul Essai'], version: 1 }],
    leases: [{ id: 'l1', kind: 'unfurnished', state: 'active', asset_ids: ['a1', 'b1'], tenants: [{ tenant_id: 't1' }], start_on: '2026-01-01', term_months: 36, rent_cents: 75000, provision_cents: 0, due_day: 5, version: 2 }],
    ...state,
  } })
}

test('the cockpit names a lease\'s total overdue and its number of rent calls', async ({ page }) => {
  await mock(page, { overviewMonth: { [period]: { up_to_date: false, anomalies: [overdue] } } })
  const violations = await watchCSP(page)
  await page.goto('/')
  const item = page.getByText(/en retard sur 2 échéance\(s\), depuis 55 jour\(s\)/)
  await expect(item).toHaveCount(1)
  await expect(item).toContainText(/1\s500,00\s€/)
  expect(violations).toEqual([])
})

test('the box of a lease in arrears shows them on its next-step card', async ({ page }) => {
  await mock(page, { overviewNext: { b1: { actions: [overdue] } } })
  await page.goto('/assets/b1/overview')
  const card = page.getByTestId('next-step')
  await expect(card).toContainText('en retard sur 2 échéance(s)')
  await expect(card.getByRole('link').first()).toHaveAttribute('href', '/leases/l1/billing')
})
