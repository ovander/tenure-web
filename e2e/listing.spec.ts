import { expect, test, type Page } from '@playwright/test'
import { watchCSP } from './csp'

// S21 (tenure-api RENT-SPEC-023, Q-144): the asset's gallery, its listing
// checked then issued into its AN and exported, the reletting steps of a
// vacant asset, and the facts the mentions need (main rooms, the DPE's GES
// class and estimate).

const owner = '00000000-0000-7000-8000-000000000001'
const shares = [{ owner_id: owner, bp: 10000 }]
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
async function mock(page: Page, state: Record<string, unknown> = {}): Promise<void> {
  await page.request.post('/__mock/reset')
  await page.request.post('/__mock/state', { data: {
    assets: [{ id: 'a1', kind: 'apartment', address: '7 rue A, Lyon', surface_hundredths_m2: 4500, main_rooms: 2, version: 1, shares }],
    ...state,
  } })
}
const requests = async (page: Page) => (await (await page.request.get('/__mock/requests')).json()) as { method: string; path: string; body?: Record<string, unknown>; ifMatch?: string }[]

test('the gallery: photos added, the first the cover, captioned, moved, made cover, removed', async ({ page }) => {
  await mock(page)
  const violations = await watchCSP(page)
  await page.goto('/assets/a1/photos')
  await expect(page.getByTestId('gallery-empty')).toBeVisible()
  await page.getByTestId('photo-input').setInputFiles([
    { name: 'sejour.png', mimeType: 'image/png', buffer: png },
    { name: 'cuisine.png', mimeType: 'image/png', buffer: png },
  ])
  const photos = page.getByTestId('gallery-photo')
  await expect(photos).toHaveCount(2)
  await expect(photos.nth(0).getByTestId('cover-badge')).toBeVisible()
  await expect(photos.nth(1).getByTestId('cover-badge')).toHaveCount(0)
  // Shown from the archive through its signed link, under tenure's CSP.
  await expect(photos.nth(0).getByTestId('gallery-img')).toHaveAttribute('src', /\/photo\//)
  const uploads = (await requests(page)).filter((r) => r.method === 'POST' && r.path === '/assets/a1/photos')
  expect(uploads).toHaveLength(2)
  // Resized on the device: sent as a JPEG.
  expect(uploads[0].body?.file).toBe('sejour.jpg')

  await photos.nth(1).getByTestId('photo-caption').fill('Cuisine équipée')
  await photos.nth(1).getByTestId('photo-caption').press('Enter')
  await expect.poll(async () => (await requests(page)).filter((r) => r.method === 'PUT').length).toBe(1)
  // The second photo moves first, then becomes the cover.
  await page.getByTestId('gallery-photo').nth(1).getByTestId('photo-before').click()
  await expect(page.getByTestId('gallery-photo').nth(0).getByTestId('photo-caption')).toHaveValue('Cuisine équipée')
  await page.getByTestId('gallery-photo').nth(0).getByTestId('photo-cover').click()
  await expect(page.getByTestId('gallery-photo').nth(0).getByTestId('cover-badge')).toBeVisible()
  await expect(page.getByTestId('cover-badge')).toHaveCount(1)
  const puts = (await requests(page)).filter((r) => r.method === 'PUT')
  expect(puts.map((r) => r.body?.position)).toEqual([1, 0, 0])
  expect(puts.every((r) => r.ifMatch?.startsWith('W/"'))).toBe(true)

  await page.getByTestId('gallery-photo').nth(1).getByTestId('photo-remove').click()
  await page.getByTestId('confirm').click()
  await expect(page.getByTestId('gallery-photo')).toHaveCount(1)
  expect(violations).toEqual([])
})

test('a refused upload says why', async ({ page }) => {
  await mock(page, { photoUploadFails: true })
  await page.goto('/assets/a1/photos')
  await page.getByTestId('photo-input').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByText('Le fichier contient un virus.')).toBeVisible()
  await expect(page.getByTestId('gallery-empty')).toBeVisible()
})

test('a listing: its mentions named, filled, issued into its AN, exported', async ({ page }) => {
  await mock(page, { assetPhotos: [{ id: '00000000-0000-7000-8000-0000000000f1', asset_id: 'a1', caption: 'Séjour', position: 0, cover: true, version: 1 }] })
  const violations = await watchCSP(page)
  await page.goto('/assets/a1/listing')
  await expect(page.getByTestId('listing-none')).toContainText('pas encore d’annonce')
  await page.getByTestId('listing-start').click()
  // The draft starts with the gallery's photos; its checks name what is missing.
  await expect(page.getByTestId('l-photo')).toHaveCount(1)
  await expect(page.getByTestId('l-photo')).toHaveAttribute('aria-pressed', 'true')
  const missing = page.getByTestId('check-missing')
  await expect(missing).toHaveCount(4)
  await expect(missing.first()).toHaveText('Donnez un titre à l’annonce.')
  await expect(page.getByTestId('l-issue')).toBeDisabled()

  await page.getByTestId('l-title').fill('T2 lumineux')
  await page.getByTestId('l-body').fill('Proche du métro.')
  await page.locator('#l_available').fill('01/01/2099')
  await page.locator('#l_available').press('Tab')
  // The charges mode is named by its field label (#180).
  await expect(page.getByRole('combobox', { name: 'Mode des charges', exact: true })).toBeVisible()
  await page.locator('#l_rent').fill('700')
  await page.locator('#l_rent').press('Tab')
  await expect(page.getByTestId('l-dirty')).toBeVisible()
  await expect(page.getByTestId('l-issue')).toBeDisabled()
  await page.getByTestId('l-save').click()
  await expect(page.getByTestId('check-ready')).toBeVisible()
  const put = (await requests(page)).filter((r) => r.method === 'PUT' && r.path.startsWith('/listings/')).at(-1)
  expect(put?.body).toMatchObject({ title: 'T2 lumineux', body: 'Proche du métro.', available_on: '2099-01-01', rent_cents: 70000, charges_mode: 'provision',
    photos: [{ source: 'asset', photo_id: '00000000-0000-7000-8000-0000000000f1' }] })
  expect(put?.ifMatch).toBe('W/"1"')

  await page.getByTestId('l-issue').click()
  await page.getByTestId('confirm').click()
  await expect(page.getByTestId('listing-number')).toContainText(/Annonce AN-.+ émise le/)
  // The AN is signed as an attachment: the button says it downloads (#143).
  await expect(page.getByTestId('listing-pdf')).toHaveText('Télécharger le PDF')
  const issue = (await requests(page)).filter((r) => r.path.endsWith('/issue')).at(-1)
  expect(issue?.body).toEqual({ dry_run: false })
  expect(issue?.ifMatch).toBe('W/"2"')

  await page.getByTestId('listing-export').click()
  await expect(page.getByTestId('export-text')).toHaveValue(/T2 lumineux[\s\S]*Loyer : 700,00 €/)
  await expect(page.getByTestId('export-photo')).toHaveCount(1)
  // Issued: no form any more; a new draft may follow.
  await expect(page.getByTestId('listing-form')).toHaveCount(0)
  await expect(page.getByTestId('listing-new')).toBeVisible()
  expect(violations).toEqual([])
})

test('a listing whose dwelling may not be let says so, with its warnings', async ({ page }) => {
  await mock(page, {
    listings: [{ id: 'l1', asset_id: 'a1', state: 'draft', title: 'T2', body: 'x', available_on: '2099-01-01', rent_cents: 70000, charges_mode: 'provision', photos: [], version: 4 }],
    listingChecks: { ready: false, missing: [{ code: 'deposit', detail: 'Le dépôt de garantie dépasse son plafond de 700,00 €.' }],
      forbidden: { code: 'dpe_forbidden', detail: 'Un logement classé G ne peut plus être loué à cette date : la classe F au plus est exigée.' },
      warnings: [{ code: 'rent_above_relocation', detail: 'En zone tendue, le loyer ne peut dépasser celui du bail précédent révisé, soit 680,00 €.' }],
      mentions: { total_cents: 75000, energy_class: 'G', ges_class: 'F', energy_cost_low_cents: 90000, energy_cost_high_cents: 124000,
        energy_cost_year: 2023, energy_cost_year_from: 2021, excessive_wording: 'Logement à consommation énergétique excessive', relocation_limit_cents: 68000 } },
  })
  await page.goto('/assets/a1/listing')
  await expect(page.getByTestId('check-forbidden')).toContainText('classé G')
  // An amount reads as the API words it.
  await expect(page.getByTestId('check-missing')).toHaveText(/plafond de 700,00\s€/)
  await expect(page.getByTestId('check-warning')).toContainText('680,00')
  await expect(page.getByTestId('mention-dpe')).toHaveText('DPE : classe énergie G, classe GES F')
  // The estimate the listing prints, with its price years (#161).
  await expect(page.getByTestId('mention-energy-cost')).toHaveText(/entre 900,00\s€ et 1\s240,00\s€ par an \(prix moyens de l’énergie de 2021 à 2023\)/)
  await expect(page.getByTestId('mentions')).toContainText('Logement à consommation énergétique excessive')
  await expect(page.getByTestId('l-issue')).toBeDisabled()
})

test('a listing changed elsewhere reloads and keeps what was typed', async ({ page }) => {
  await mock(page, { listings: [{ id: 'l1', asset_id: 'a1', state: 'draft', title: '', body: '', rent_cents: 0, charges_mode: 'provision', photos: [], version: 1 }] })
  await page.goto('/assets/a1/listing')
  await page.getByTestId('l-title').fill('Mon titre')
  await page.request.post('/__mock/state', { data: { listings: [{ id: 'l1', asset_id: 'a1', state: 'draft', title: 'Autre', body: '', rent_cents: 0, charges_mode: 'provision', photos: [], version: 2 }] } })
  await page.getByTestId('l-save').click()
  await expect(page.getByText('L’annonce a changé ailleurs')).toBeVisible()
  await expect(page.getByTestId('l-title')).toHaveValue('Mon titre')
  await page.getByTestId('l-save').click()
  await expect.poll(async () => (await requests(page)).filter((r) => r.method === 'PUT' && r.path === '/listings/l1').map((r) => r.ifMatch)).toEqual(['W/"1"', 'W/"2"'])
})

test('the last exit inventory\'s photos are offered beside the gallery, chosen and saved (#135)', async ({ page }) => {
  // The mock archive serves uuid-shaped photo ids only.
  const inv = '00000000-0000-7000-8000-0000000000e9', x1 = '00000000-0000-7000-8000-0000000000e1', x2 = '00000000-0000-7000-8000-0000000000e2'
  await mock(page, {
    assetPhotos: [{ id: 'g1', asset_id: 'a1', sha256: 'a'.repeat(64), width: 4, height: 3, caption: 'Séjour', position: 0, cover: true, version: 1 }],
    exitPhotos: { a1: { inventory_id: inv, done_on: '2026-10-31', photos: [
      { photo_id: x1, room: 'Séjour', item: 'Murs' }, { photo_id: x2, room: 'Cuisine', item: 'Évier' }] } },
    listings: [{ id: 'l1', asset_id: 'a1', state: 'draft', title: 'T2', body: '', rent_cents: 0, charges_mode: 'provision',
      photos: [{ source: 'asset', photo_id: 'g1', position: 0 }], version: 1 }],
  })
  const violations = await watchCSP(page)
  await page.goto('/assets/a1/listing')
  await expect(page.getByTestId('l-exit-title')).toContainText('État des lieux de sortie du 31/10/2026')
  await expect(page.getByTestId('l-exit-photo')).toHaveCount(2)
  await expect(page.getByTestId('l-exit-photo').nth(1)).toHaveAccessibleName('Photo de l’état des lieux de sortie : Cuisine, Évier')
  // Each image through the inventory's signed link.
  await expect(page.getByTestId('l-exit-img').first()).toHaveJSProperty('naturalWidth', 40)
  expect((await requests(page)).some((r) => r.path === `/inventories/${inv}/photos/${x1}/content`)).toBe(true)
  // Chosen after the gallery's photo, it is second, and saved from the inventory.
  await page.getByTestId('l-exit-photo').nth(1).click()
  await expect(page.getByTestId('l-exit-photo').nth(1)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('l-exit-photo').nth(1).getByTestId('l-exit-rank')).toHaveText('2')
  await page.getByTestId('l-save').click()
  await expect.poll(async () => (await requests(page)).filter((r) => r.method === 'PUT' && r.path === '/listings/l1').at(-1)?.body?.photos)
    .toEqual([{ source: 'asset', photo_id: 'g1' }, { source: 'inventory', photo_id: x2 }])
  expect(violations).toEqual([])
})

test('a failing exit photos request leaves the listing and its gallery usable (Graphify, #136)', async ({ page }) => {
  await mock(page, { listings: [{ id: 'l1', asset_id: 'a1', state: 'draft', title: 'T2', body: '', rent_cents: 0, charges_mode: 'provision', photos: [], version: 1 }] })
  await page.route('**/api/v1/assets/a1/exit-photos', (r) => r.fulfill({ status: 503, contentType: 'application/problem+json', body: '{"status":503,"title":"Indisponible"}' }))
  await page.goto('/assets/a1/listing')
  await expect(page.getByTestId('l-title')).toHaveValue('T2')
  await expect(page.getByTestId('l-exit-photo')).toHaveCount(0)
})

test('exit photos chosen but no longer offered are named and can be taken out (Graphify, #136)', async ({ page }) => {
  // The draft holds a photo of an older exit inventory; the last one offers none.
  await mock(page, { listings: [{ id: 'l1', asset_id: 'a1', state: 'draft', title: 'T2', body: '', rent_cents: 0, charges_mode: 'provision',
    photos: [{ source: 'inventory', photo_id: '00000000-0000-7000-8000-0000000000d1', position: 0 }], version: 1 }] })
  await page.goto('/assets/a1/listing')
  await expect(page.getByTestId('l-exit-stale')).toContainText('1 photo')
  await page.getByTestId('l-exit-stale-drop').click()
  await expect(page.getByTestId('l-exit-stale')).toHaveCount(0)
  await page.getByTestId('l-save').click()
  await expect.poll(async () => (await requests(page)).filter((r) => r.method === 'PUT' && r.path === '/listings/l1').at(-1)?.body?.photos).toEqual([])
})

test('without an exit inventory, only the gallery is offered (#135)', async ({ page }) => {
  await mock(page, { listings: [{ id: 'l1', asset_id: 'a1', state: 'draft', title: '', body: '', rent_cents: 0, charges_mode: 'provision', photos: [], version: 1 }] })
  await page.goto('/assets/a1/listing')
  await expect(page.getByTestId('l-title')).toBeVisible()
  await expect(page.getByTestId('l-exit-title')).toHaveCount(0)
  await expect(page.getByTestId('l-exit-photo')).toHaveCount(0)
})

test('a vacant asset\'s reletting steps read and open the gallery and the listing', async ({ page }) => {
  await mock(page, { overviewNext: { a1: { actions: [
    { kind: 'rent_check', severity: 'to_act', asset_id: 'a1', since: '2026-11-29', days: 0 },
    { kind: 'photos', severity: 'to_act', asset_id: 'a1', since: '2026-11-29', days: 0 },
    { kind: 'listing', severity: 'to_act', asset_id: 'a1', since: '2026-11-29', days: 0 },
    { kind: 'lease_create', severity: 'to_act', asset_id: 'a1', since: '2026-11-29', days: 0 },
  ] } } })
  await page.goto('/assets/a1/overview')
  await expect(page.getByTestId('next-step')).toContainText('Vérifier le loyer de la future location dans son annonce.')
  await page.getByTestId('next-more').click()
  const next = page.getByTestId('next-step')
  await expect(next).toContainText('Ajouter des photos du bien.')
  await expect(next).toContainText('Préparer et émettre l’annonce.')
  await expect(next).not.toContainText('overview.kind')
  await expect(next.getByRole('link', { name: /photos du bien/ })).toHaveAttribute('href', '/assets/a1/photos')
  await expect(next.getByRole('link', { name: /émettre l’annonce/ })).toHaveAttribute('href', '/assets/a1/listing')
})

test('the accountant sees neither the photos nor the listing', async ({ page }) => {
  await mock(page, { role: 'accountant' })
  await page.goto('/assets/a1/overview')
  await expect(page.getByTestId('tab-overview')).toBeVisible()
  await expect(page.getByTestId('tab-photos')).toHaveCount(0)
  await expect(page.getByTestId('tab-listing')).toHaveCount(0)
})

test('the facts a listing shows: main rooms on the asset, the DPE\'s GES class and estimate', async ({ page }) => {
  await mock(page)
  await page.goto('/assets/a1/edit')
  await page.locator('#main_rooms').fill('3')
  await page.getByTestId('save').click()
  await expect(page.getByTestId('asset-title')).toBeVisible()
  const put = (await requests(page)).filter((r) => r.method === 'PUT' && r.path === '/assets/a1').at(-1)
  expect(put?.body?.main_rooms).toBe(3)

  await page.goto('/assets/a1/overview')
  await page.getByTestId('add-diagnostic').click()
  await page.locator('#diag_kind').click()
  await page.getByRole('option', { name: /DPE/ }).click()
  await page.locator('#diag_done').fill('15/03/2025')
  await page.locator('#diag_done').press('Tab')
  await page.locator('#diag_result').click()
  await page.getByRole('option', { name: 'D', exact: true }).click()
  await page.locator('#diag_ges').click()
  await page.getByRole('option', { name: 'E', exact: true }).click()
  await page.locator('#diag_cost_low').fill('900')
  await page.locator('#diag_cost_high').fill('1 240')
  // A reversed period is refused with a word, never cut to a number (#147).
  await page.locator('#diag_cost_year').fill('2023-2021')
  await page.locator('#diag_cost_year').press('Tab')
  await expect(page.locator('#diag_cost_year')).toHaveValue('2023-2021')
  await page.getByTestId('save-diagnostic').click()
  await expect(page.getByTestId('diagnostic-dialog')).toContainText('Une année (2023) ou une période (2021-2023)')
  expect((await requests(page)).filter((r) => r.method === 'POST' && r.path.endsWith('/diagnostics'))).toHaveLength(0)
  // The prices of several years, as recent reports index them (#155).
  await page.locator('#diag_cost_year').fill('2021-2023')
  await page.locator('#diag_cost_year').press('Tab')
  await page.getByTestId('save-diagnostic').click()
  await expect(page.getByTestId('diagnostics')).toContainText('15/03/2025')
  const diag = (await requests(page)).filter((r) => r.method === 'POST' && r.path.endsWith('/diagnostics')).at(-1)
  expect(diag?.body).toMatchObject({ kind: 'dpe', result: 'D', ges_class: 'E', energy_cost_low_cents: 90000, energy_cost_high_cents: 124000,
    energy_cost_year: 2023, energy_cost_year_from: 2021 })
})

test('a photo whose link expired asks for a new one, once (Graphify, #130)', async ({ page }) => {
  await mock(page, { assetPhotos: [{ id: '00000000-0000-7000-8000-0000000000f1', asset_id: 'a1', caption: 'Séjour', position: 0, cover: true, version: 1 }] })
  let served = 0
  // The first link has expired: the archive refuses it.
  await page.route('**/photo/00000000-0000-7000-8000-0000000000f1', (r) => (++served === 1 ? r.fulfill({ status: 403, body: '' }) : r.continue()))
  await page.goto('/assets/a1/photos')
  await expect.poll(async () => (await requests(page)).filter((r) => r.path.endsWith('/content')).length).toBe(2)
  // The image loaded from its new link (the mock archive serves a 40 × 30 image).
  await expect(page.getByTestId('gallery-img')).toHaveJSProperty('naturalWidth', 40)
})

test('an edit made while the listing saves stays in the form, unsaved (Graphify, #130)', async ({ page }) => {
  await mock(page, { listings: [{ id: 'l1', asset_id: 'a1', state: 'draft', title: '', body: '', rent_cents: 0, charges_mode: 'provision', photos: [], version: 1 }] })
  await page.goto('/assets/a1/listing')
  let release: () => void = () => {}
  const held = new Promise<void>((ok) => (release = ok))
  await page.route('**/api/v1/listings/l1', async (r) => {
    if (r.request().method() === 'PUT') await held
    await r.continue()
  })
  await page.getByTestId('l-title').fill('T2')
  await page.getByTestId('l-save').click()
  // While the save runs, the owner goes on typing.
  await page.getByTestId('l-body').fill('Écrit pendant l’enregistrement')
  release()
  await expect.poll(async () => (await requests(page)).filter((r) => r.method === 'PUT').length).toBe(1)
  await expect(page.getByTestId('l-body')).toHaveValue('Écrit pendant l’enregistrement')
  await expect(page.getByTestId('l-dirty')).toBeVisible()
  await expect(page.getByTestId('l-save')).toBeEnabled()
})

test('a DPE figure emptied on the same report is erased explicitly, the estimate as a whole (#133)', async ({ page }) => {
  await mock(page, { diagnostics: [{ id: 'd1', asset_id: 'a1', kind: 'dpe', done_on: '2025-03-15', result: 'D', ges_class: 'E',
    energy_cost_low_cents: 90000, energy_cost_high_cents: 124000, energy_cost_year: 2023, version: 1 }] })
  const puts = async () => (await requests(page)).filter((r) => r.method === 'PUT' && r.path === '/diagnostics/d1')
  await page.goto('/assets/a1/overview')
  await page.getByTestId('edit-diagnostic').click()
  await expect(page.locator('#diag_cost_low')).toHaveValue('900,00')
  // One figure of the estimate emptied: the three go together.
  await page.locator('#diag_cost_low').fill('')
  await page.locator('#diag_cost_low').press('Tab')
  await page.getByTestId('save-diagnostic').click()
  await expect(page.getByTestId('error-diag_cost_low')).toContainText('renseignez les trois, ou videz les trois')
  expect(await puts()).toHaveLength(0)
  // All three emptied: the estimate is erased, the GES class kept.
  await page.locator('#diag_cost_high').fill('')
  await page.locator('#diag_cost_high').press('Tab')
  await page.locator('#diag_cost_year').fill('')
  await page.locator('#diag_cost_year').press('Tab')
  await page.getByTestId('save-diagnostic').click()
  await expect.poll(async () => (await puts()).length).toBe(1)
  let body = (await puts()).at(-1)?.body
  expect(body).toMatchObject({ done_on: '2025-03-15', clear_energy_cost: true, ges_class: 'E' })
  expect(body).not.toHaveProperty('clear_ges_class')
  expect(body).not.toHaveProperty('energy_cost_low_cents')
  await expect(page.getByTestId('diagnostic-dialog')).toBeHidden()
  // Then the GES class, cleared in its list.
  await page.getByTestId('edit-diagnostic').click()
  await expect(page.locator('#diag_cost_low')).toHaveValue('')
  await page.getByTestId('diagnostic-dialog').locator('[data-pc-name="select"]:has(#diag_ges) [data-pc-section="clearicon"]').click()
  await page.getByTestId('save-diagnostic').click()
  await expect.poll(async () => (await puts()).length).toBe(2)
  body = (await puts()).at(-1)?.body
  expect(body).toMatchObject({ clear_ges_class: true })
  expect(body).not.toHaveProperty('ges_class')
  expect(body).not.toHaveProperty('clear_energy_cost')
})

test('a DPE given another date and then its own again keeps its figures (Graphify, #134)', async ({ page }) => {
  await mock(page, { diagnostics: [{ id: 'd1', asset_id: 'a1', kind: 'dpe', done_on: '2025-03-15', result: 'D', ges_class: 'E',
    energy_cost_low_cents: 90000, energy_cost_high_cents: 124000, energy_cost_year: 2023, version: 1 }] })
  await page.goto('/assets/a1/overview')
  await page.getByTestId('edit-diagnostic').click()
  await page.locator('#diag_done').fill('10/11/2026')
  await page.locator('#diag_done').press('Tab')
  await expect(page.locator('#diag_cost_low')).toHaveValue('')
  await page.locator('#diag_done').fill('15/03/2025')
  await page.locator('#diag_done').press('Tab')
  await expect(page.locator('#diag_cost_low')).toHaveValue('900,00')
  await page.getByTestId('save-diagnostic').click()
  await expect.poll(async () => (await requests(page)).filter((r) => r.method === 'PUT' && r.path === '/diagnostics/d1').length).toBe(1)
  const put = (await requests(page)).filter((r) => r.method === 'PUT' && r.path === '/diagnostics/d1').at(-1)
  expect(put?.body).toMatchObject({ done_on: '2025-03-15', ges_class: 'E', energy_cost_low_cents: 90000, energy_cost_high_cents: 124000, energy_cost_year: 2023 })
  expect(put?.body).not.toHaveProperty('clear_ges_class')
  expect(put?.body).not.toHaveProperty('clear_energy_cost')
})

test('a DPE given another date does not carry the old report\'s figures (Graphify, #130)', async ({ page }) => {
  await mock(page, { diagnostics: [{ id: 'd1', asset_id: 'a1', kind: 'dpe', done_on: '2025-03-15', result: 'D', ges_class: 'E',
    energy_cost_low_cents: 90000, energy_cost_high_cents: 124000, energy_cost_year: 2023, version: 1 }] })
  await page.goto('/assets/a1/overview')
  await page.getByTestId('edit-diagnostic').click()
  await page.locator('#diag_done').fill('10/11/2026')
  await page.locator('#diag_done').press('Tab')
  await expect(page.locator('#diag_cost_low')).toHaveValue('')
  await page.getByTestId('save-diagnostic').click()
  await expect.poll(async () => (await requests(page)).filter((r) => r.method === 'PUT' && r.path === '/diagnostics/d1').length).toBe(1)
  const put = (await requests(page)).filter((r) => r.method === 'PUT' && r.path === '/diagnostics/d1').at(-1)
  expect(put?.body).toMatchObject({ done_on: '2026-11-10', result: 'D' })
  expect(put?.body).not.toHaveProperty('ges_class')
  expect(put?.body).not.toHaveProperty('energy_cost_low_cents')
})

test('a save that meets an ended session keeps the page and what was typed (#147)', async ({ page }) => {
  await mock(page)
  await page.goto('/assets/a1/edit')
  await page.locator('#main_rooms').fill('4')
  // The session ends while the owner types.
  await page.request.post('/__mock/state', { data: { authenticated: false } })
  await page.getByTestId('save').click()
  await expect(page.getByTestId('session-ended')).toBeVisible()
  await expect(page.getByTestId('session-ended')).toContainText('ce que vous avez saisi est conservé')
  await expect(page).toHaveURL(/\/assets\/a1\/edit$/)
  await expect(page.locator('#main_rooms')).toHaveValue('4')
  // Signed in again elsewhere: the same save goes through.
  await page.request.post('/__mock/state', { data: { authenticated: true } })
  await page.getByTestId('session-ended').getByRole('button', { name: 'Annuler' }).click()
  await page.getByTestId('save').click()
  await expect(page.getByTestId('asset-title')).toBeVisible()
})

test('a DPE priced on a single year sends no first year (Graphify, #158)', async ({ page }) => {
  await mock(page)
  await page.goto('/assets/a1/overview')
  await page.getByTestId('add-diagnostic').click()
  await page.locator('#diag_kind').click()
  await page.getByRole('option', { name: /DPE/ }).click()
  await page.locator('#diag_done').fill('15/03/2025')
  await page.locator('#diag_done').press('Tab')
  await page.locator('#diag_result').click()
  await page.getByRole('option', { name: 'D', exact: true }).click()
  await page.locator('#diag_ges').click()
  await page.getByRole('option', { name: 'E', exact: true }).click()
  await page.locator('#diag_cost_low').fill('900')
  await page.locator('#diag_cost_high').fill('1 240')
  await page.locator('#diag_cost_year').fill('2023')
  await page.locator('#diag_cost_year').press('Tab')
  await page.getByTestId('save-diagnostic').click()
  await expect(page.getByTestId('diagnostics')).toContainText('15/03/2025')
  const diag = (await requests(page)).filter((r) => r.method === 'POST' && r.path.endsWith('/diagnostics')).at(-1)
  expect(diag?.body).toMatchObject({ kind: 'dpe', energy_cost_year: 2023 })
  expect(diag?.body).not.toHaveProperty('energy_cost_year_from')
})

test('a DPE period narrowed to one year, then erased, keeps no first year (Graphify, #158)', async ({ page }) => {
  await mock(page, { diagnostics: [{ id: 'd1', asset_id: 'a1', kind: 'dpe', done_on: '2025-03-15', result: 'D', ges_class: 'E',
    energy_cost_low_cents: 90000, energy_cost_high_cents: 124000, energy_cost_year: 2023, energy_cost_year_from: 2021, version: 1 }] })
  const stored = async () => ((await (await page.request.get('/api/v1/assets/a1/diagnostics')).json()) as Record<string, unknown>[])[0]
  await page.goto('/assets/a1/overview')
  await page.getByTestId('edit-diagnostic').click()
  await expect(page.locator('#diag_cost_year')).toHaveValue('2021-2023')
  // Narrowed to one year: the estimate is restated without a first year.
  await page.locator('#diag_cost_year').fill('2023')
  await page.locator('#diag_cost_year').press('Tab')
  await page.getByTestId('save-diagnostic').click()
  await expect(page.getByTestId('diagnostic-dialog')).toBeHidden()
  expect(await stored()).not.toHaveProperty('energy_cost_year_from')
  // Back to a period, then the estimate erased as a whole: no first year left.
  await page.getByTestId('edit-diagnostic').click()
  await page.locator('#diag_cost_year').fill('2021-2023')
  await page.locator('#diag_cost_year').press('Tab')
  await page.getByTestId('save-diagnostic').click()
  await expect(page.getByTestId('diagnostic-dialog')).toBeHidden()
  expect(await stored()).toMatchObject({ energy_cost_year_from: 2021 })
  await page.getByTestId('edit-diagnostic').click()
  for (const f of ['#diag_cost_low', '#diag_cost_high', '#diag_cost_year']) {
    await page.locator(f).fill('')
    await page.locator(f).press('Tab')
  }
  await page.getByTestId('save-diagnostic').click()
  await expect(page.getByTestId('diagnostic-dialog')).toBeHidden()
  expect(await stored()).not.toHaveProperty('energy_cost_year_from')
})
