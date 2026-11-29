import { expect, test, type Page } from '@playwright/test'
import { watchCSP } from './csp'

// The findings of the 1.0 gate rehearsal (#123): the lease tabs read again
// after a header action, a partial receipt is not a quittance, a
// reconciliation with no lease has nothing to issue, the Documents screen
// shows neither template codes nor raw periods and keeps its actions at
// tablet width, and the small words.

const owner = '00000000-0000-7000-8000-000000000001'
const shares = [{ owner_id: owner, bp: 10000 }]
const base = {
  assets: [
    { id: 'a1', kind: 'apartment', address: '12 rue des Lilas, Lyon', version: 1, shares },
    { id: 'a2', kind: 'apartment', address: '4 rue Vide, Lyon', version: 1, shares },
  ],
  diagnostics: [{ id: 'd1', asset_id: 'a1', kind: 'dpe', done_on: '2025-03-15', valid_until: '2035-03-15', result: 'C', version: 1 }],
  tenants: [{ id: 't1', names: ['Jeanne Martin'], version: 1 }],
  leases: [
    { id: 'l1', kind: 'unfurnished', state: 'draft', asset_ids: ['a1'], tenants: [{ tenant_id: 't1' }], start_on: '2099-01-01', term_months: 36, rent_cents: 80000, provision_cents: 5000, due_day: 5, version: 1 },
  ],
}
async function mock(page: Page, state: Record<string, unknown> = {}): Promise<void> {
  await page.request.post('/__mock/reset')
  await page.request.post('/__mock/state', { data: { ...base, ...state } })
}
async function confirm(page: Page): Promise<void> {
  await page.getByTestId('confirm').click()
  await expect(page.getByTestId('confirm-dialog')).toBeHidden()
}

test('a contract generated from the header shows in the contract tab at once', async ({ page }) => {
  await mock(page)
  const violations = await watchCSP(page)
  await page.goto('/leases/l1/contract')
  await expect(page.getByTestId('generate')).toBeEnabled()
  await expect(page.getByText(/CT-00000001-2026-/)).toHaveCount(0)
  await page.getByTestId('generate').click()
  await confirm(page)
  // No reload: the tab reads the lease's documents again.
  await expect(page.getByText(/CT-00000001-2026-0001/)).toBeVisible()
  expect(violations).toEqual([])
})

test('a refresh that cannot read the documents says so and shows no stale contract (Graphify, #124)', async ({ page }) => {
  await mock(page)
  await page.goto('/leases/l1/contract')
  await expect(page.getByTestId('generate')).toBeEnabled()
  // From now on the lease's documents cannot be read.
  await page.route('**/api/v1/leases/l1/documents', (r) => r.fulfill({ status: 500, contentType: 'application/problem+json', body: '{"status":500,"title":"Erreur"}' }))
  await page.getByTestId('generate').click()
  await confirm(page)
  await expect(page.getByTestId('contract-load-failed')).toBeVisible()
  await expect(page.getByText(/CT-00000001-2026-/)).toHaveCount(0)
})

test('the next steps read again after an action of the header', async ({ page }) => {
  await mock(page, {
    leaseDocs: [{ id: 'ld1', lease_id: 'l1', kind: 'contract', number: 'CT-00000001-2026-0001', document_id: 'doc1', issued_at: '2026-11-20T09:00:00Z', sha256: 'a'.repeat(64), lease_version: 1 }],
    uploads: [{ id: 'u1', lease_id: 'l1', class: 'contract', signs_document_id: 'doc1', original_name: 'contrat-signe.pdf' }],
    inventories: [{ id: 'i1', lease_id: 'l1', kind: 'entry', state: 'signed' }],
    overviewNext: { l1: { actions: [{ kind: 'activate', lease_id: 'l1', asset_id: 'a1', severity: 'to_act' }] } },
  })
  await page.goto('/leases/l1/overview')
  await expect(page.getByTestId('next-step')).toContainText('activer le bail')
  // The API's next steps once the lease runs: nothing left.
  await page.request.post('/__mock/state', { data: { overviewNext: { l1: { actions: [] } } } })
  await page.getByTestId('action-activate').click()
  await confirm(page)
  await expect(page.getByTestId('lease-state')).toHaveText('en cours')
  await expect(page.getByTestId('next-step-none')).toBeVisible()
})

const archive = [
  { id: 'q1', class: 'receipt', asset_id: 'a1', lease_id: 'l1', period: '2026-11', number: 'QL-00000001-2026-0001', template_version: 'v1', source: 'generated', sha256: '1'.repeat(64), issued_at: '2026-11-10T09:00:00Z' },
  { id: 'p1', class: 'receipt', partial: true, asset_id: 'a1', lease_id: 'l1', period: '2026-10', number: 'QL-00000001-2026-0002', template_version: 'v1', source: 'generated', sha256: '2'.repeat(64), issued_at: '2026-11-11T09:00:00Z' },
  { id: 'c1', class: 'rent_call', asset_id: 'a1', lease_id: 'l1', period: '2026-12', number: 'AL-00000001-2026-0003', template_version: 'v1', source: 'generated', sha256: '3'.repeat(64), issued_at: '2026-11-25T09:00:00Z' },
]

test('Documents names a partial receipt, a period in words, and no template code', async ({ page }) => {
  await mock(page, { archive })
  await page.goto('/documents?year=2026')
  const rows = page.getByTestId('archive').locator('tbody tr')
  await expect(rows).toHaveCount(3)
  const row = (n: string) => rows.filter({ hasText: n })
  await expect(row('QL-00000001-2026-0001').getByTestId('doc-class')).toHaveText('Quittance')
  await expect(row('QL-00000001-2026-0002').getByTestId('doc-class')).toHaveText('Reçu partiel')
  await expect(row('QL-00000001-2026-0001').getByTestId('doc-period')).toHaveText('novembre 2026')
  await expect(row('AL-00000001-2026-0003').getByTestId('doc-period')).toHaveText('décembre 2026')
  await expect(page.getByTestId('archive')).not.toContainText('modèle')
  await expect(page.getByTestId('archive')).not.toContainText('v1')
  await expect(page.getByTestId('doc-name').first()).toHaveText('Document généré')
})

test('at tablet width the Documents actions stay reachable', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 })
  await mock(page, { archive })
  await page.goto('/documents?year=2026')
  const cancel = page.getByTestId('archive-cancel')
  await expect(cancel).toHaveCount(1)
  await cancel.scrollIntoViewIfNeeded()
  await expect(cancel).toBeInViewport()
  const box = await cancel.boundingBox()
  const scroll = await page.getByTestId('archive-scroll').boundingBox()
  // The button lies inside the table's own scroll box, never cut by the page.
  expect(box && scroll && box.x >= scroll.x - 2 && box.x + box.width <= scroll.x + scroll.width + 2).toBe(true)
  expect(await page.locator('html').evaluate((h) => h.scrollWidth <= h.clientWidth)).toBe(true)
})

test('a reconciliation with no lease says there is nothing to issue', async ({ page }) => {
  await mock(page, {
    recons: [{
      id: 'r2', asset_id: 'a2', exercise_start: '2025-01-01', exercise_end: '2025-12-31', exercise_year: 2025, state: 'allocated', version: 2,
      totals: { exercise_days: 365, total_cents: 50000, recoverable_cents: 50000, non_recoverable_cents: 0, vacancy_days: 365, vacancy_cents: 50000, cancellations: [] },
      lines: [],
    }],
  })
  await page.goto('/reconciliations/r2?step=issue')
  await expect(page.getByTestId('recon-no-lease')).toContainText('il n’y a pas de décompte à émettre')
  await expect(page.getByTestId('issue-recon')).toHaveCount(0)
})

test('a settlement reads lower-case after its comma', async ({ page }) => {
  await mock(page, {
    leases: [{ id: 'l1', kind: 'unfurnished', state: 'active', asset_ids: ['a1'], tenants: [{ tenant_id: 't1' }], start_on: '2025-01-01', term_months: 36, rent_cents: 80000, provision_cents: 5000, due_day: 5, version: 2 }],
    recons: [{
      id: 'r1', asset_id: 'a1', exercise_start: '2025-01-01', exercise_end: '2025-12-31', exercise_year: 2025, state: 'allocated', version: 2,
      totals: { exercise_days: 365, total_cents: 71230, recoverable_cents: 71230, non_recoverable_cents: 0, vacancy_days: 0, vacancy_cents: 0, cancellations: [] },
      lines: [{
        id: 'ln1', lease_id: 'l1', days: 365, allocated_cents: 71230, provisions_cents: 60000, balance_cents: 11230, spread: false, instalments: [],
        proposed_provision_cents: 6000, new_provision_cents: 6000, apply_provision: false, settlement: 'fee', version: 1,
      }],
    }],
  })
  await page.goto('/reconciliations/r1?step=issue')
  const written = page.getByTestId('to-write')
  await expect(written).toContainText(', sur le prochain appel de loyer')
  await expect(written).not.toContainText(', Sur')
  await expect(written).not.toHaveText(/\s,/)
})

test('a new charge belongs to the exercise the ledger shows', async ({ page }) => {
  await mock(page)
  await page.goto('/charges?asset=a1&year=2025')
  await page.getByTestId('add-charge').click()
  await expect(page.locator('#ch_year')).toHaveValue('2025')
})
