import { expect, test, type Page } from '@playwright/test'
import { watchCSP } from './csp'

// S22 (tenure-api RENT-SPEC-023 slice 2, Q-145): the asset's candidate files,
// with or without its issued listing; people, income and documents filed by
// category; completeness and the ratio, shown without a verdict; a file
// chosen into a draft lease, the others rejected; a file erased at once.

const owner = '00000000-0000-7000-8000-000000000001'
const shares = [{ owner_id: owner, bp: 10000 }]
const pdf = Buffer.from('%PDF-1.4\n%%EOF\n')
// Made-up categories on purpose: the screen reads them from the API.
const documents = {
  categories: [{ code: 'identity', label: 'Pièce d’identité (test)' }, { code: 'resources', label: 'Ressources (test)' }],
  required: { applicant: ['identity', 'resources'], guarantor: ['identity'] },
}
async function mock(page: Page, state: Record<string, unknown> = {}): Promise<void> {
  await page.request.post('/__mock/reset')
  await page.request.post('/__mock/state', { data: {
    assets: [{ id: 'a1', kind: 'apartment', address: '7 rue A, Lyon', version: 1, shares }],
    listings: [{ id: 'l1', asset_id: 'a1', state: 'issued', number: 'AN-TEST-1', rent_cents: 80000, charges_cents: 7000, available_on: '2027-01-01', version: 2 }],
    extraParams: { 'candidate.documents': documents },
    ...state,
  } })
}
const requests = async (page: Page) => (await (await page.request.get('/__mock/requests')).json()) as { method: string; path: string; body?: Record<string, unknown> }[]
async function choose(page: Page, locator: string, option: string): Promise<void> {
  await page.locator(locator).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}
async function newFile(page: Page, label: string, rent?: string): Promise<void> {
  await page.getByTestId('c-new').click()
  await page.getByTestId('c-label').fill(label)
  if (rent) {
    await page.getByTestId('c-with-listing').click()
    await page.locator('#c_rent').fill(rent)
    await page.locator('#c_rent').blur()
  }
  await page.getByTestId('c-create-save').click()
}

test('a file: an applicant, the ratio on the listing, documents by category, then chosen into a draft lease', async ({ page }) => {
  await mock(page)
  const violations = await watchCSP(page)
  await page.goto('/assets/a1/candidates')
  await expect(page.getByTestId('c-empty')).toBeVisible()

  await newFile(page, 'Dossier A')
  const file = page.getByTestId('c-file')
  await expect(file).toContainText('Dossier A')
  await page.getByTestId('c-add-person').click()
  await page.getByTestId('p-first').fill('Test')
  await page.getByTestId('p-last').fill('Exemple')
  await page.locator('#p_income').fill('2750')
  await page.locator('#p_income').blur()
  await page.getByTestId('save-person').click()
  // 2 750 € over 870 € (rent 800 + charges 70, the listing's): 3,16 times.
  await expect(page.getByTestId('c-ratio-detail')).toHaveText('3,16 × le loyer')
  await expect(page.getByTestId('c-missing')).toContainText('Pièce d’identité (test), Ressources (test)')

  const person = file.locator('[data-test^="c-person-"]').first()
  const pid = ((await person.getAttribute('data-test')) ?? '').replace('c-person-', '')
  // Each person's category list names the person it uploads for (#180).
  await expect(page.getByRole('combobox', { name: 'Catégorie de pièce de Test Exemple' })).toBeVisible()
  await choose(page, `[data-test="c-cat-${pid}"]`, 'Pièce d’identité (test)')
  await page.locator(`#doc-${pid}`).setInputFiles({ name: 'id.pdf', mimeType: 'application/pdf', buffer: pdf })
  await page.getByTestId(`c-send-${pid}`).click()
  await expect(file.getByTestId('c-doc')).toHaveCount(1)
  await expect(page.getByTestId('c-missing')).toHaveText('Manque : Ressources (test)')
  const upload = (await requests(page)).find((r) => r.method === 'POST' && r.path === `/candidate-people/${pid}/documents`)
  expect(upload?.body?.category).toBe('identity')

  // A second file, without the listing: its own rent; no applicant, no ratio.
  await newFile(page, 'Dossier B', '700')
  await expect(page.getByTestId('c-file')).toContainText('Dossier B')
  const created = (await requests(page)).filter((r) => r.method === 'POST' && r.path === '/assets/a1/candidates')
  expect(created[0].body?.listing_id).toBe('l1')
  expect(created[1].body?.listing_id).toBeUndefined()
  expect(created[1].body?.rent_cents).toBe(70000)
  await expect(page.getByTestId('c-ratio-detail')).toHaveText('—')

  // Choose the first: the other open file is announced as rejected.
  await page.locator('[data-test^="c-row-"]', { hasText: 'Dossier A' }).click()
  await page.getByTestId('c-choose').click()
  await expect(page.getByTestId('choose-others')).toContainText('1 autres dossiers')
  // The legal term and the last IRL come from the API's parameters.
  await expect(page.locator('#c_term')).toHaveValue('30')
  await expect(page.locator('#c_irlq')).toHaveValue('2026-Q2')
  await page.getByTestId('confirm-choose').click()
  await expect(page.getByTestId('c-chosen')).toBeVisible()
  const decision = (await requests(page)).find((r) => r.method === 'POST' && r.path.endsWith('/decision'))
  expect(decision?.body?.decision).toBe('choose')
  expect(decision?.body?.lease).toMatchObject({ term_months: 30, irl_ref_quarter: '2026-Q2', irl_ref_value: 14632, start_on: '2027-01-01' })
  const rows = page.locator('[data-test^="c-row-"]')
  await expect(rows.filter({ hasText: 'Dossier A' }).getByTestId('c-state')).toHaveText('Retenu')
  await expect(rows.filter({ hasText: 'Dossier B' }).getByTestId('c-state')).toHaveText('Refusé')
  expect(violations).toEqual([])
})

test('a file erased at once keeps only its trace; a decided file no longer changes', async ({ page }) => {
  await mock(page)
  await page.goto('/assets/a1/candidates')
  await newFile(page, 'Dossier C')
  await page.getByTestId('c-reject').click()
  await page.getByTestId('confirm').click()
  await expect(page.getByTestId('c-file')).toContainText('Refusé')
  // Decided: no person, no decision any more; erasing stays possible.
  await expect(page.getByTestId('c-add-person')).toHaveCount(0)
  await expect(page.getByTestId('c-choose')).toHaveCount(0)
  await page.getByTestId('c-erase').click()
  await page.getByTestId('confirm').click()
  await expect(page.getByTestId('c-erased')).toBeVisible()
  await expect(page.locator('[data-test^="c-row-"]').first()).toContainText('Dossier effacé')
  expect((await requests(page)).some((r) => r.method === 'DELETE' && r.path.startsWith('/candidates/'))).toBe(true)
})

test('choosing a file without applicant says why', async ({ page }) => {
  await mock(page)
  await page.goto('/assets/a1/candidates')
  await newFile(page, 'Garant seul')
  await page.getByTestId('c-add-person').click()
  await choose(page, '[data-test="p-role"]', 'Garant')
  await page.getByTestId('p-last').fill('Garant')
  await page.getByTestId('save-person').click()
  await page.getByTestId('c-choose').click()
  await page.getByTestId('confirm-choose').click()
  await expect(page.getByTestId('choose-error')).toContainText('aucun candidat locataire')
})

test('the accountant has no candidates tab', async ({ page }) => {
  await mock(page, { role: 'accountant' })
  await page.goto('/assets/a1/overview')
  await expect(page.getByTestId('tab-overview')).toBeVisible()
  await expect(page.getByTestId('tab-candidates')).toHaveCount(0)
})

test('a file answering a furnished listing is chosen into a furnished lease', async ({ page }) => {
  await mock(page, { listings: [{ id: 'l1', asset_id: 'a1', state: 'issued', number: 'AN-TEST-2', furnished: true, rent_cents: 60000, charges_cents: 5000, available_on: '2027-01-01', version: 2 }] })
  await page.goto('/assets/a1/candidates')
  await newFile(page, 'Meublé')
  await page.getByTestId('c-add-person').click()
  await page.getByTestId('p-last').fill('Exemple')
  await page.getByTestId('save-person').click()
  await page.getByTestId('c-choose').click()
  // The legal term of a furnished lease, from the API's parameters.
  await expect(page.locator('#c_term')).toHaveValue('10')
  await page.getByTestId('confirm-choose').click()
  await expect(page.getByTestId('c-chosen')).toBeVisible()
  const decision = (await requests(page)).find((r) => r.method === 'POST' && r.path.endsWith('/decision'))
  expect(decision?.body?.lease).toMatchObject({ kind: 'furnished', term_months: 10 })
})

test('the lease kind changed in the choice brings its own legal term', async ({ page }) => {
  await mock(page)
  await page.goto('/assets/a1/candidates')
  await newFile(page, 'Changement')
  await page.getByTestId('c-add-person').click()
  await page.getByTestId('p-last').fill('Exemple')
  await page.getByTestId('save-person').click()
  await page.getByTestId('c-choose').click()
  await expect(page.locator('#c_term')).toHaveValue('30')
  await choose(page, '#c_kind', 'Location meublée')
  await expect(page.locator('#c_term')).toHaveValue('10')
})

test('a closed listing is not offered to a new file', async ({ page }) => {
  await mock(page, { listings: [{ id: 'l1', asset_id: 'a1', state: 'closed', number: 'AN-TEST-3', rent_cents: 60000, charges_cents: 5000, version: 3 }] })
  await page.goto('/assets/a1/candidates')
  await page.getByTestId('c-new').click()
  await expect(page.getByTestId('c-with-listing')).toHaveCount(0)
  await page.getByTestId('c-label').fill('Sans annonce')
  await page.locator('#c_rent').fill('600')
  await page.locator('#c_rent').blur()
  await page.getByTestId('c-create-save').click()
  await expect(page.getByTestId('c-file')).toContainText('Sans annonce')
  const created = (await requests(page)).find((r) => r.method === 'POST' && r.path === '/assets/a1/candidates')
  expect(created?.body?.listing_id).toBeUndefined()
})

test('a late answer for an older start never replaces the term of the current one', async ({ page }) => {
  // The listing's start answers late (30 months), the new start at once
  // (36 months): the late answer must not win (Graphify, #140).
  await mock(page, {
    paramsAt: { '2027-06-01': { lease_term_months: { unfurnished: 36, furnished: 10 } } },
    slowParamsAt: { '2027-01-01': 1500 },
  })
  await page.goto('/assets/a1/candidates')
  await newFile(page, 'Course')
  await page.getByTestId('c-add-person').click()
  await page.getByTestId('p-last').fill('Exemple')
  await page.getByTestId('save-person').click()
  await page.getByTestId('c-choose').click()
  await page.locator('#c_start').fill('01/06/2027')
  await page.locator('#c_start').press('Tab')
  await expect(page.locator('#c_term')).toHaveValue('36')
  await page.waitForTimeout(2000)
  await expect(page.locator('#c_term')).toHaveValue('36')
})

test('a file answering an older listing lets the API take its kind', async ({ page }) => {
  // The file answered a furnished listing l0; the asset's issued listing is
  // now another, unfurnished one: the dialog does not guess the kind.
  await mock(page, {
    listings: [{ id: 'l2', asset_id: 'a1', state: 'issued', number: 'AN-TEST-4', furnished: false, rent_cents: 60000, charges_cents: 5000, version: 1 }],
    candidates: [{ id: 'f0', asset_id: 'a1', label: 'Ancien', listing_id: 'l0', state: 'open', version: 1,
      people: [{ id: 'p0', role: 'applicant', last_name: 'Ancien', documents: [], version: 1 }] }],
  })
  await page.goto('/assets/a1/candidates')
  await page.locator('[data-test="c-row-f0"]').click()
  await page.getByTestId('c-choose').click()
  await page.locator('#c_term').fill('12')
  await page.getByTestId('confirm-choose').click()
  await expect(page.getByTestId('c-chosen')).toBeVisible()
  const decision = (await requests(page)).find((r) => r.method === 'POST' && r.path.endsWith('/decision'))
  expect((decision?.body?.lease as Record<string, unknown>)?.kind).toBeUndefined()
})

test('a person removed meanwhile is never added back by a retried save', async ({ page }) => {
  await mock(page, {
    removeOnStale: true,
    candidates: [{ id: 'f1', asset_id: 'a1', label: 'Concurrent', state: 'open', version: 1,
      people: [{ id: 'p1', role: 'applicant', last_name: 'Concurrent', documents: [], version: 2 }] }],
  })
  await page.goto('/assets/a1/candidates')
  await page.locator('[data-test="c-row-f1"]').click()
  // Another user saved the person meanwhile: the screen's version is stale.
  await page.request.post('/__mock/state', { data: { candidates: [{ id: 'f1', asset_id: 'a1', label: 'Concurrent', state: 'open', version: 2,
    people: [{ id: 'p1', role: 'applicant', last_name: 'Concurrent', documents: [], version: 3 }] }], removeOnStale: true } })
  await page.locator('[data-test="c-person-p1"]').getByRole('button', { name: 'Modifier' }).click()
  await page.getByTestId('p-first').fill('Nouveau')
  await page.getByTestId('save-person').click()
  await expect(page.getByTestId('person-dialog')).toContainText('retirée')
  await expect(page.getByTestId('save-person')).toBeDisabled()
  expect((await requests(page)).some((r) => r.method === 'POST' && r.path === '/candidates/f1/people')).toBe(false)
})

test('the rent shown at once, why a ratio is missing, the next missing category, each removal worded, the erasure dated', async ({ page }) => {
  await mock(page)
  await page.goto('/assets/a1/candidates')
  // Without a listing: its own rent, shown before anyone is entered (tenure-api #340).
  await newFile(page, 'Dossier D', '700')
  await expect(page.getByTestId('c-assessment')).toContainText('700,00')
  await expect(page.getByTestId('c-ratio-detail')).toHaveText('—')

  await page.getByTestId('c-add-person').click()
  await page.getByTestId('p-first').fill('Test')
  await page.getByTestId('p-last').fill('Candidat')
  await page.getByTestId('save-person').click()
  await expect(page.getByTestId('c-ratio-detail')).toHaveText('revenus d’un candidat non saisis')
  await page.getByTestId('c-add-person').click()
  await choose(page, '[data-test="p-role"]', 'Garant')
  await page.getByTestId('p-first').fill('Test')
  await page.getByTestId('p-last').fill('Garant')
  await page.getByTestId('save-person').click()
  await expect(page.getByTestId('c-ratio-guarantors')).toHaveText('revenus d’un candidat non saisis')

  const file = page.getByTestId('c-file')
  const applicant = file.locator('[data-test^="c-person-"]', { hasText: 'Candidat' })
  await applicant.getByRole('button', { name: 'Modifier' }).click()
  await page.locator('#p_income').fill('2100')
  await page.locator('#p_income').blur()
  await page.getByTestId('save-person').click()
  await expect(page.getByTestId('c-ratio-detail')).toHaveText('3,00 × le loyer')
  await expect(page.getByTestId('c-ratio-guarantors')).toHaveText('revenus d’un garant non saisis')

  // Filed: the selector moves to the category still missing.
  const pid = ((await applicant.getAttribute('data-test')) ?? '').replace('c-person-', '')
  await expect(page.locator(`[data-test="c-cat-${pid}"]`)).toContainText('Pièce d’identité (test)')
  await page.locator(`#doc-${pid}`).setInputFiles({ name: 'id.pdf', mimeType: 'application/pdf', buffer: pdf })
  await page.getByTestId(`c-send-${pid}`).click()
  await expect(applicant.getByTestId('c-doc')).toHaveCount(1)
  // The link is signed as an attachment: the button says it downloads (#143).
  await expect(applicant.getByTestId('c-doc').getByRole('button', { name: 'Télécharger', exact: true })).toBeVisible()
  await expect(page.locator(`[data-test="c-cat-${pid}"]`)).toContainText('Ressources (test)')
  // PrimeVue's own labels are French too: the toast's close button.
  await expect(page.locator('.p-toast').getByRole('button', { name: 'Fermer' }).first()).toBeAttached()

  // Each removal says what it removes.
  await applicant.getByRole('button', { name: 'Supprimer la pièce' }).click()
  const dialog = page.getByTestId('confirm-dialog')
  await expect(dialog).toContainText('Supprimer la pièce')
  await expect(dialog).toContainText('La pièce « Pièce d’identité (test) » est supprimée, sans retour possible.')
  await expect(dialog.getByRole('button', { name: 'Fermer' })).toBeVisible()
  await page.getByTestId('confirm').click()
  await expect(applicant.getByTestId('c-doc')).toHaveCount(0)
  const guarantor = file.locator('[data-test^="c-person-"]', { hasText: 'Garant' })
  await guarantor.getByRole('button', { name: 'Retirer la personne' }).click()
  await expect(dialog).toContainText('Retirer la personne')
  await expect(dialog).toContainText('« Test Garant » est retiré du dossier avec ses pièces, sans retour possible.')
  await expect(page.getByTestId('confirm')).toHaveText('Retirer')
  await page.getByTestId('confirm').click()
  await expect(file.locator('[data-test^="c-person-"]')).toHaveCount(1)

  // Erased: the trace says when.
  await page.getByTestId('c-erase').click()
  await page.getByTestId('confirm').click()
  await expect(page.getByTestId('c-erased')).toBeVisible()
  const today = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date())
  await expect(page.getByTestId('c-file')).toContainText(`effacé le ${today}`)
})
