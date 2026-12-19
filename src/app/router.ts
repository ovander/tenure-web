// Routes of RENT-FE-001 §2. Screens not built yet show « Bientôt disponible »;
// every route needs a session (a missing one goes to Socrate through the BFF).
import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useSession } from '@/stores/session'
import { currentPeriod } from '@/i18n/format'
import type { Key } from '@/i18n'

declare module 'vue-router' {
  interface RouteMeta {
    title?: Key
    ownerOnly?: boolean
    // the route exists in a person's scope only, or an SCI's only (Q-W42).
    scopeKind?: 'person' | 'sci'
  }
}


export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: () => import('@/features/home/HomeView.vue'), meta: { title: 'nav.home' } },
  { path: '/assets', name: 'assets', component: () => import('@/features/portfolio/AssetsList.vue'), meta: { title: 'nav.assets' } },
  { path: '/assets/new', name: 'asset-new', component: () => import('@/features/portfolio/AssetForm.vue'), meta: { title: 'nav.assets', ownerOnly: true } },
  { path: '/inventories/:id/completions', name: 'inventory-completions', component: () => import('@/features/inventory/CompletionsView.vue'), meta: { title: 'nav.assets' } },
  { path: '/inventories/:id/compare', name: 'inventory-compare', component: () => import('@/features/inventory/CompareView.vue'), meta: { title: 'nav.assets' } },
  { path: '/inventories/:id/review', name: 'inventory-review', component: () => import('@/features/inventory/ReviewView.vue'), meta: { title: 'nav.assets' } },
  { path: '/inventories/:id/capture', name: 'inventory-capture', component: () => import('@/features/inventory/CaptureView.vue'), meta: { title: 'nav.assets' } },
  { path: '/assets/:id/layout', name: 'asset-layout', component: () => import('@/features/inventory/LayoutView.vue'), meta: { title: 'nav.assets' } },
  { path: '/assets/:id/edit', name: 'asset-edit', component: () => import('@/features/portfolio/AssetForm.vue'), meta: { title: 'nav.assets', ownerOnly: true } },
  { path: '/assets/:id/:tab(overview|leases|photos|listing|candidates|charges|loans|furnished|documents|deadlines|activity)?', name: 'asset', component: () => import('@/features/portfolio/AssetHub.vue'), meta: { title: 'nav.assets' } },
  { path: '/leases/new', name: 'lease-new', component: () => import('@/features/lease/LeaseForm.vue'), meta: { title: 'nav.assets', ownerOnly: true } },
  { path: '/leases/:id/edit', name: 'lease-edit', component: () => import('@/features/lease/LeaseForm.vue'), meta: { title: 'nav.assets', ownerOnly: true } },
  { path: '/leases/:id/:tab(overview|contract|guarantees|billing|inventories|deposit|activity)?', name: 'lease', component: () => import('@/features/lease/LeaseHub.vue'), meta: { title: 'nav.assets' } },
  { path: '/billing', redirect: () => `/billing/${currentPeriod()}` },
  { path: '/billing/payments', name: 'payments', component: () => import('@/features/billing/PaymentsView.vue'), meta: { title: 'nav.billing' } },
  { path: '/billing/:period(\\d{4}-\\d{2})', name: 'billing', component: () => import('@/features/billing/BillingMonth.vue'), meta: { title: 'nav.billing' } },
  { path: '/bank', name: 'bank', component: () => import('@/features/bank/BankView.vue'), meta: { title: 'nav.bank' } },
  { path: '/charges', name: 'charges', component: () => import('@/features/charges/ChargesLedger.vue'), meta: { title: 'nav.charges' } },
  { path: '/reconciliations/:id', name: 'reconciliation', component: () => import('@/features/charges/ReconciliationWizard.vue'), meta: { title: 'nav.charges' } },
  { path: '/tax', redirect: () => `/tax/${Number(currentPeriod().slice(0, 4)) - 1}` },
  { path: '/tax/:year(\\d{4})', name: 'tax', component: () => import('@/features/tax/TaxYear.vue'), meta: { title: 'nav.tax', scopeKind: 'person' } },
  { path: '/dashboard', redirect: () => `/dashboard/${currentPeriod().slice(0, 4)}` },
  { path: '/dashboard/:year(\\d{4})', name: 'dashboard', component: () => import('@/features/dashboard/DashboardView.vue'), meta: { title: 'nav.dashboard' } },
  { path: '/ledger', redirect: () => `/ledger/${currentPeriod().slice(0, 4)}` },
  { path: '/ledger/:year(\\d{4})', name: 'ledger', component: () => import('@/features/ledger/LedgerView.vue'), meta: { title: 'nav.ledger' } },
  { path: '/bic', redirect: () => `/bic/${Number(currentPeriod().slice(0, 4)) - 1}` },
  { path: '/bic/:year(\\d{4})', name: 'bic', component: () => import('@/features/bic/BICView.vue'), meta: { title: 'nav.bic', scopeKind: 'person' } },
  { path: '/shares', redirect: () => `/shares/${Number(currentPeriod().slice(0, 4)) - 1}` },
  { path: '/shares/:year(\\d{4})', name: 'shares', component: () => import('@/features/sci/SharesView.vue'), meta: { title: 'nav.shares', scopeKind: 'person' } },
  { path: '/sci', name: 'sci', component: () => import('@/features/sci/SciView.vue'), meta: { title: 'nav.sci', scopeKind: 'sci' } },
  { path: '/sci/2072', redirect: () => `/sci/2072/${Number(currentPeriod().slice(0, 4)) - 1}` },
  { path: '/sci/2072/:year(\\d{4})', name: 'sci-2072', component: () => import('@/features/sci/Sci2072View.vue'), meta: { title: 'nav.sci2072', scopeKind: 'sci' } },
  { path: '/maintenance/:tab(incidents|contracts|contractors)?', name: 'maintenance', component: () => import('@/features/maintenance/MaintenanceView.vue'), meta: { title: 'nav.maintenance' } },
  { path: '/documents', name: 'documents', component: () => import('@/features/documents/DocumentsView.vue'), meta: { title: 'nav.documents' } },
  {
    path: '/settings',
    component: () => import('@/features/settings/SettingsView.vue'),
    meta: { title: 'nav.settings' },
    children: [
      { path: '', redirect: '/settings/profile' },
      { path: 'profile', name: 'profile', component: () => import('@/features/settings/ProfileView.vue'), meta: { title: 'settings.profile' } },
      { path: 'templates', name: 'templates', component: () => import('@/features/settings/TemplatesView.vue'), meta: { title: 'settings.templates' } },
      { path: 'params', name: 'params', component: () => import('@/features/settings/ParamsView.vue'), meta: { title: 'settings.params' } },
      { path: 'about', name: 'about', component: () => import('@/features/settings/AboutView.vue'), meta: { title: 'settings.about' } },
      { path: 'grants', name: 'grants', component: () => import('@/features/settings/GrantsView.vue'), meta: { title: 'settings.grants', ownerOnly: true } },
    ],
  },
  { path: '/:rest(.*)*', name: 'not-found', component: () => import('@/features/common/NotFound.vue') },
]

export const router = createRouter({ history: createWebHistory(), routes })

router.beforeEach(async (to) => {
  const s = useSession()
  if (!s.session) {
    if (!(await s.load())) return false // on the way to Socrate
  }
  // Without a profile only the home (its invitation) and the settings answer;
  // every other page needs a portfolio (tenure-api auth/no-scope).
  if (!s.scopes.length && to.name !== 'home' && !to.matched.some((r) => r.path === '/settings')) return { name: 'home' }
  if (to.meta.ownerOnly && !s.canWrite) return { name: 'home' }
  if (to.meta.scopeKind && to.meta.scopeKind !== (s.isSCI ? 'sci' : 'person')) return { name: 'home' }
  return true
})
