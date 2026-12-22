import { afterEach, describe, expect, it } from 'vitest'
import { dictionariesForTest, language, setLanguage, t } from './index'

afterEach(() => setLanguage('fr'))

describe('i18n', () => {
  it('has the same keys in French and English', () => {
    expect(Object.keys(dictionariesForTest.en).sort()).toEqual(Object.keys(dictionariesForTest.fr).sort())
  })
  it('defaults to French and replaces placeholders', () => {
    expect(language.value).toBe('fr')
    expect(t('home.welcome', { name: 'Anne' })).toBe('Bonjour Anne')
  })
  it('switches to English, and anything else is French', () => {
    setLanguage('en')
    expect(t('nav.home')).toBe('Home')
    expect(document.documentElement.lang).toBe('en')
    setLanguage('de')
    expect(t('nav.home')).toBe('Accueil')
  })
  // Every template class tenure renders (tenure-api templates/) has its
  // name, never the class shown in Settings › Templates (#178).
  it.each(['amendment', 'cancellation', 'contract', 'deposit_receipt', 'inventory', 'inventory_completion', 'listing', 'notice', 'receipt',
    'recovery', 'regularisation', 'renewal', 'rent_call', 'restitution', 'revision_notice', 'surety', 'tax_summary'])('names the template %s', (c) => {
    for (const l of ['fr', 'en'] as const) expect((dictionariesForTest[l] as Record<string, string>)[`template.name.${c}`], `${l}.${c}`).toBeTruthy()
  })
  // Every job of tenure-api's scheduler (RENT-BE-001 §5) has its name in the
  // home page's last runs, never its raw key (ANO-13, #186).
  it.each(['archive.retention', 'archive.verify', 'audit.head', 'audit.verify', 'billing.monthly', 'billing.receipts', 'billing.reminders',
    'candidates.purge', 'charges.reconcile', 'irl.cache', 'irl.fetch', 'tax.annual'])('names the job %s', (j) => {
    for (const l of ['fr', 'en'] as const) expect((dictionariesForTest[l] as Record<string, string>)[`job.${j}`], `${l}.${j}`).toBeTruthy()
  })
  // Every action tenure-api records in an owner's audit trail has a label in
  // the activity list, never its raw key (ANO-09, #182). Lifted from the API's
  // audit.Record calls, the composed ones expanded (lease.*, billing.<kind>.issue,
  // document.export.<state>, maintenance.incident_<action>, reconciliation.<action>).
  it.each([
    'asset.create', 'asset.photo.add', 'asset.photo.reject', 'asset.photo.remove', 'asset.photo.update', 'asset.photo.view', 'asset.update',
    'bic.declaration', 'bic.fixed_asset', 'bic.fixed_asset_update', 'bic.grid', 'billing.cancellation.issue', 'billing.partial_receipt.issue',
    'billing.payment_plan', 'billing.payment_plan_cancel', 'billing.receipt.issue', 'billing.recovery_letter', 'billing.recovery_step',
    'billing.regularisation.issue', 'billing.reminder', 'billing.rent_call.issue', 'billing.revision_notice.issue', 'candidate.choose',
    'candidate.create', 'candidate.document.add', 'candidate.document.reject', 'candidate.document.remove', 'candidate.document.view',
    'candidate.erase', 'candidate.person.add', 'candidate.person.remove', 'candidate.person.update', 'candidate.purge', 'candidate.purge.schedule',
    'candidate.reject', 'candidate.update', 'charge.bank_paid', 'charge.create', 'charge.import', 'charge.update', 'dashboard.export',
    'deposit.deduction.create', 'deposit.deduction.delete', 'deposit.settle', 'diagnostic.create', 'diagnostic.update', 'document.deliver',
    'document.download', 'document.export', 'document.export.failed', 'document.export.ready', 'document.reject', 'document.upload', 'entity.create',
    'entity.update', 'grant.create', 'grant.revoke', 'guarantee.create', 'guarantee.document', 'guarantee.update', 'inventory.completion.create',
    'inventory.completion.decide', 'inventory.create', 'inventory.grid.create', 'inventory.grid.update', 'inventory.item.add',
    'inventory.item.update', 'inventory.keys.update', 'inventory.meters.update', 'inventory.photo.add', 'inventory.photo.reject',
    'inventory.photo.view', 'inventory.signature.add', 'inventory.signature.cancel', 'inventory.signature.refresh', 'inventory.signature.request',
    'inventory.transition', 'inventory.update', 'irl.override', 'layout.seed', 'layout.update', 'lease.activate', 'lease.amend', 'lease.close',
    'lease.contract', 'lease.create', 'lease.end', 'lease.notice', 'lease.notice_letter', 'lease.provision', 'lease.renewal_answer',
    'lease.renewal_letter', 'lease.renewal_reception', 'lease.renewal_steps', 'lease.revise', 'lease.update', 'lease.vetuste_grid', 'ledger.export',
    'listing.close', 'listing.create', 'listing.export', 'listing.issue', 'listing.update', 'loan.create', 'loan.update', 'maintenance.contract',
    'maintenance.contract_update', 'maintenance.contractor', 'maintenance.contractor_update', 'maintenance.incident', 'maintenance.incident_cancel',
    'maintenance.incident_done', 'maintenance.incident_invoice', 'maintenance.incident_quote', 'maintenance.incident_schedule',
    'maintenance.incident_update', 'maintenance.visit', 'me.export', 'owner.create', 'owner.update', 'params.put', 'payment.bank_account',
    'payment.bank_auto_match', 'payment.bank_import', 'payment.bank_line', 'payment.bank_linked', 'payment.bank_match', 'payment.create',
    'payment.match', 'payment.update', 'reconciliation.allocate', 'reconciliation.cancel', 'reconciliation.create', 'reconciliation.issue',
    'reconciliation.line', 'reconciliation.settle', 'sci.associate.create', 'sci.associate.update', 'sci.declaration', 'sci.movement', 'tax.draft',
    'tax.export', 'tax.issue', 'tenant.create', 'tenant.update'
  ])('labels the audited action %s', (a) => {
    for (const l of ['fr', 'en'] as const) expect((dictionariesForTest[l] as Record<string, string>)[`action.${a}`], `${l}.${a}`).toBeTruthy()
  })
})
