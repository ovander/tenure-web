// Test server for the Playwright smoke: it serves dist/ the way tenure does
// (tenure-api internal/httpapi/static.go): the CSP of the web app with a fresh
// style nonce written into index.html, an SPA fallback, and long caching of
// hashed assets. /bff and /api/v1 are mocks whose state the tests set through
// /__mock (never part of the bundle).
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { extname, join, normalize } from 'node:path'
import { leaseRoutes } from './mock-leases.mjs'
import { billingRoutes } from './mock-billing.mjs'
import { chargeRoutes } from './mock-charges.mjs'
import { taxRoutes } from './mock-tax.mjs'
import { docRoutes } from './mock-docs.mjs'
import { inventoryRoutes } from './mock-inventory.mjs'
import { depositRoutes } from './mock-deposit.mjs'
import { bankRoutes } from './mock-bank.mjs'
import { ledgerRoutes } from './mock-ledger.mjs'
import { maintenanceRoutes } from './mock-maintenance.mjs'
import { bicRoutes } from './mock-bic.mjs'
import { sciRoutes } from './mock-sci.mjs'
import { listingRoutes } from './mock-listing.mjs'
import { candidateRoutes } from './mock-candidates.mjs'

const dist = new URL('../dist/', import.meta.url).pathname
const port = Number(process.env.PORT ?? 4173)
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json',
}
// The archive: inventory photos come from the object store's own origin
// through signed links (tenure-api Q-110, INV-OD-12), here a second port.
const archivePort = port + 1
const archive = `http://127.0.0.1:${archivePort}`
export const csp = (nonce) =>
  "default-src 'self'; script-src 'self'; " + `style-src 'self' 'nonce-${nonce}'; ` +
  `img-src 'self' data: blob: ${archive}; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; ` +
  "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

const fresh = () => ({
  authenticated: true,
  csrf: 'csrf-test-token',
  owner: { id: '00000000-0000-7000-8000-000000000001', legal_name: 'Bailleur Test', address: '1 rue de la Paix, Paris', tax_id: '', language: 'fr', version: 3 },
  extraScopes: [],
  // role of the scope's own row: 'owner', or another role to read a granted scope only
  role: 'owner',
  assets: [],
  diagnostics: [],
  events: [],
  seq: 0,
  tenants: [],
  leases: [],
  leaseDocs: [],
  guarantees: [],
  inventories: [],
  uploads: [],
  // Legal parameters, made up on purpose: the app must read them, never know
  // them (tenure-api /params, /params/irl).
  params: {
    lease_term_months: { unfurnished: 30, unfurnished_legal_owner: 60, furnished: 10, furnished_student: 8 },
    mobility_term_months: { min: 2, max: 8 },
    'deposit_max_months.unfurnished': 1,
    'deposit_max_months.furnished': 3,
    'deposit_max_months.mobility': 0,
  },
  irl: [{ quarter: '2026-Q1', value: 14590, published_on: '2026-04-15' }, { quarter: '2026-Q2', value: 14632, published_on: '2026-07-15' }],
  runs: [{ id: 'r1', job: 'billing.monthly', period: '2026-11', status: 'succeeded', finished_at: '2026-11-01T05:00:12Z' }],
  requests: [],
  archive,
})
let state = fresh()
const leases = (...a) => leaseRoutes({ state, json, invalid, uuid, record })(...a)
const billing = (...a) => billingRoutes({ state, json, invalid, uuid, record })(...a)
const charges = (...a) => chargeRoutes({ state, json, invalid, uuid, record })(...a)
const tax = (...a) => taxRoutes({ state, json, invalid, uuid, record })(...a)
const docs = (...a) => docRoutes({ state, json, invalid, uuid, record })(...a)
const inventory = (...a) => inventoryRoutes({ state, json, invalid, uuid, record })(...a)
const deposit = (...a) => depositRoutes({ state, json, invalid, uuid, record })(...a)
const bank = (...a) => bankRoutes({ state, json, invalid, uuid, record })(...a)
const ledger = (...a) => ledgerRoutes({ state, json, invalid, uuid, record })(...a)
const maintenance = (...a) => maintenanceRoutes({ state, json, invalid, uuid, record })(...a)
const bicMock = (...a) => bicRoutes({ state, json, invalid, uuid, record })(...a)
const sciMock = (...a) => sciRoutes({ state, json, invalid, uuid, record })(...a)
const listingMock = (...a) => listingRoutes({ state, json, invalid, uuid, record })(...a)
const candidateMock = (...a) => candidateRoutes({ state, json, invalid, uuid, record })(...a)

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json', ...headers })
  res.end(JSON.stringify(body))
  return true
}
// body reads a JSON body, or a multipart one as its fields, the file part
// becoming its file name.
const body = async (req) => {
  let s = ''
  for await (const c of req) s += c
  const ct = req.headers['content-type'] ?? ''
  if (ct.startsWith('multipart/form-data')) {
    const out = {}
    for (const m of s.matchAll(/Content-Disposition: form-data; name="([^"]+)"(?:; filename="([^"]*)")?\r\n(?:[^\r]*\r\n)*?\r\n([\s\S]*?)\r\n--/g))
      out[m[1]] = m[2] !== undefined ? m[2] : m[3]
    return out
  }
  return s ? JSON.parse(s) : undefined
}

function me() {
  const o = state.owner
  const own = o ? [{ owner_id: o.id, legal_name: o.legal_name, role: state.role, kind: 'person' }] : []
  const scopes = [...own, ...state.extraScopes]
  return { sub: 'sub-test', admin: !!state.admin, language: o?.language ?? 'fr', scopes, active_scope: scopes[0], owner: o }
}

async function api(req, res, path) {
  const unsafe = !['GET', 'HEAD'].includes(req.method)
  const entry = { method: req.method, path, query: new URL(req.url, 'http://x').search, csrf: req.headers['x-csrf-token'], scope: req.headers['x-owner-scope'], ifMatch: req.headers['if-match'] }
  if (unsafe) entry.body = await body(req)
  state.requests.push(entry)
  if (!state.authenticated) return json(res, 401, { type: 'auth/unauthenticated', status: 401, title: 'Authentification requise.' })
  // state.delay[path] slows a GET down, to put a screen's load in a race.
  if (!unsafe && state.delay?.[path]) await new Promise((r) => setTimeout(r, state.delay[path]))
  if (unsafe && entry.csrf !== state.csrf) return json(res, 403, { type: 'bff/csrf', status: 403, title: 'Jeton CSRF invalide.' })
  if (path === '/me' && req.method === 'GET') return json(res, 200, me())
  // GET /api/v1/version (tenure-api #113); state.version overrides it.
  if (path === '/version' && req.method === 'GET') return json(res, 200, state.version ?? { api: { version: 'v0.1.21', commit: '0123456789abcdef', build_time: '2026-11-07T01:00:00Z',
    stamped: true, go_version: 'go1.27.3', platform: 'linux/amd64', backendkit: 'v1.27.0', schema: '000016' }, web: { release: 'v0.21.0', sha256: 'a'.repeat(64) } })
  // GET /api/v1/calendar (tenure-api Q-116): state.calendar's items, filtered
  // by asset; absent, the route is not there and the home falls back to the
  // leases' own dates.
  if (path === '/calendar' && req.method === 'GET') {
    if (!state.calendar) return json(res, 404, { type: 'http/not-found', status: 404, title: 'Ressource introuvable.' })
    if (state.role === 'accountant') return json(res, 403, { type: 'auth/forbidden', status: 403, title: 'Accès refusé.' })
    const q = new URL(req.url, 'http://x').searchParams
    const items = state.calendar.filter((x) => !q.get('asset_id') || x.asset_id === q.get('asset_id'))
    return json(res, 200, { from: q.get('from') ?? '', to: q.get('to') ?? '', items })
  }
  // GET /api/v1/overview/* (tenure-api Q-139, Q-140): the cockpit of
  // state.overviewMonth[period] (else its default, today's month with
  // nothing to do), state.overviewSetup (else complete) for the owner only,
  // state.overviewNext[lease or asset id] (else nothing to do). The API
  // applies the rules; the mock only serves what a test sets.
  if (path.startsWith('/overview/') && req.method === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams
    if (path === '/overview/month') {
      const period = q.get('period') ?? new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'Europe/Paris' }).format(new Date()).slice(0, 7)
      const v = state.overviewMonth?.[period] ?? state.overviewMonth?.default
      const steps = ['rent_calls', 'payments', 'receipts', 'bank', 'recovery'].map((key) => ({ key, state: 'nothing', counts: {} }))
      return json(res, 200, { period, today: '2026-11-28', up_to_date: true, steps, anomalies: [], ...v })
    }
    if (path === '/overview/setup') {
      if (state.role && state.role !== 'owner') return json(res, 403, { type: 'auth/forbidden', status: 403, title: 'Accès refusé.' })
      return json(res, 200, state.overviewSetup ?? { items: [], done: 9, required: 9, complete: true })
    }
    if (path === '/overview/next') {
      const id = q.get('lease_id') ?? q.get('asset_id') ?? ''
      return json(res, 200, state.overviewNext?.[id] ?? { actions: [] })
    }
  }
  if (path === '/me' && req.method === 'PUT') {
    const v = state.owner?.version
    if (state.owner && entry.ifMatch !== `W/"${v}"`) return json(res, 412, { type: 'http/stale', status: 412, title: 'Version périmée.' })
    if (!entry.body?.legal_name) return json(res, 422, { type: 'invariant/fields', status: 422, title: 'Données invalides.', errors: [{ field: 'legal_name', message: 'Le nom est obligatoire.' }] })
    state.owner = { ...(state.owner ?? { id: '00000000-0000-7000-8000-000000000001' }), ...entry.body, version: (v ?? 0) + 1 }
    return json(res, state.owner.version === 1 ? 201 : 200, state.owner, { ETag: `W/"${state.owner.version}"` })
  }
  if (path === '/params/irl') return json(res, 200, state.irl)
  if (path === '/params') {
    const sp = new URL(req.url, 'http://x').searchParams
    const key = sp.get('key')
    const asOf = sp.get('as_of') ?? ''
    // state.extraParams adds entries for one test without replacing the defaults;
    // state.paramsAt[asOf] answers differently as of a day, after
    // state.slowParamsAt[asOf] milliseconds (an answer arriving late).
    const rows = Object.entries({ ...state.params, ...state.extraParams, ...state.paramsAt?.[asOf] }).filter(([k]) => !key || k === key).map(([k, value]) => ({ key: k, value, effective_from: '2024-01-01', source: 'test' }))
    const delay = state.slowParamsAt?.[asOf]
    if (delay) {
      setTimeout(() => json(res, 200, rows), delay)
      return
    }
    return json(res, 200, rows)
  }
  if (path.startsWith('/jobs/runs')) {
    // As the API: state.runs latest first, a page of size; latest=job keeps
    // the latest run of each job, dry runs left out (tenure-api #421).
    const sp = new URL(req.url, 'http://x').searchParams
    const size = Number(sp.get('size') ?? 10)
    let items = state.runs
    if (sp.get('latest') === 'job') {
      const seen = new Set()
      items = items.filter((r) => !r.dry_run && !seen.has(r.job) && seen.add(r.job))
    }
    return json(res, 200, { items: items.slice(0, size), total: items.length, page: 1, size })
  }
  if (listingMock(req, res, path, entry)) return
  if (candidateMock(req, res, path, entry)) return
  if (assets(req, res, path, entry)) return
  if (bank(req, res, path, entry)) return
  if (ledger(req, res, path, entry)) return
  if (maintenance(req, res, path, entry)) return
  if (bicMock(req, res, path, entry)) return
  if (sciMock(req, res, path, entry)) return
  if (billing(req, res, path, entry)) return
  if (charges(req, res, path, entry)) return
  if (tax(req, res, path, entry)) return
  if (deposit(req, res, path, entry)) return
  if (inventory(req, res, path, entry)) return
  if (docs(req, res, path, entry)) return
  if (leases(req, res, path, entry)) return
  return json(res, 404, { type: 'about:blank', status: 404, title: 'Introuvable.' })
}

// A small model of tenure-api's portfolio rules (internal/portfolio): enough for
// the screens' paths, not a second implementation.
const uuid = () => `00000000-0000-7000-8000-${String(++state.seq).padStart(12, '0')}`
const record = (action, type, id, before, after) =>
  state.events.unshift({ id: state.events.length + 1, action, entity_type: type, entity_id: id, actor_sub: 'sub-test', occurred_at: new Date().toISOString(), before, after })
function checkAsset(b) {
  const errors = []
  if (!b.address?.trim()) errors.push({ field: 'address', message: 'L’adresse est obligatoire.' })
  if (b.controlled_zone && b.kind !== 'box' && (!b.rent_control_zone || !b.rent_control_category))
    errors.push({ field: 'rent_control_zone', message: 'Zone et catégorie d’encadrement obligatoires en zone encadrée.' })
  return errors
}
const invalid = (res, errors) => json(res, 422, { type: 'invariant/fields', status: 422, title: 'Données invalides.', errors })
// As tenure-api #381: an asset's dpe_class is its DPE's class, and a class
// sent with the asset is ignored.
function withoutClass(o) {
  const c = { ...o }
  delete c.dpe_class
  return c
}

function assetView(a) {
  const d = state.diagnostics.find((x) => x.asset_id === a.id && x.kind === 'dpe' && !x.not_required_reason && x.result)
  return d ? { ...withoutClass(a), dpe_class: d.result } : withoutClass(a)
}

function assets(req, res, path, entry) {
  const m = /^\/assets(?:\/([^/]+))?(\/diagnostics)?$/.exec(path) ?? /^\/diagnostics\/([^/]+)$/.exec(path)
  if (path.startsWith('/audit/events')) {
    const q = new URL(req.url, 'http://x').searchParams
    // As tenure-api #355: lease_id reads the lease's events and those that carry it.
    const lease = q.get('lease_id')
    const items = lease
      ? state.events.filter((e) => (e.entity_type === 'lease' && e.entity_id === lease) || e.after?.lease_id === lease || e.before?.lease_id === lease)
      : state.events.filter((e) => e.entity_type === q.get('entity_type') && e.entity_id === q.get('entity_id'))
    return json(res, 200, { items, total: items.length, page: 1, size: 50 })
  }
  if (!m) return null
  const write = req.method !== 'GET'
  if (write && state.role !== 'owner') return json(res, 403, { type: 'auth/forbidden', status: 403, title: 'Accès refusé.' })
  const b = entry.body
  if (path.startsWith('/diagnostics/')) {
    const d = state.diagnostics.find((x) => x.id === m[1])
    if (!d) return json(res, 404, { status: 404 })
    if (entry.ifMatch !== `W/"${d.version}"`) return json(res, 412, { type: 'http/stale', status: 412, title: 'Version périmée.' })
    // As tenure-api: a figure not restated is kept, a figure cleared is
    // erased (tenure-api #317); the flags are not stored. The estimate, its
    // first price year included, is restated or cleared as a whole
    // (tenure-api #372).
    const { clear_ges_class: clearGES, clear_energy_cost: clearCost, ...rest } = b
    const estimate = ['energy_cost_low_cents', 'energy_cost_high_cents', 'energy_cost_year', 'energy_cost_year_from']
    if (clearCost || estimate.some((k) => k in rest)) for (const k of estimate) delete d[k]
    Object.assign(d, rest, { version: d.version + 1 })
    if (clearGES) delete d.ges_class
    return json(res, 200, d)
  }
  if (!m[1]) {
    if (req.method === 'GET') {
      const q = new URL(req.url, 'http://x').searchParams
      const page = Number(q.get('page') ?? 1), size = Number(q.get('size') ?? 20)
      return json(res, 200, { items: state.assets.slice((page - 1) * size, page * size).map(assetView), total: state.assets.length, page, size })
    }
    const errors = checkAsset(b)
    if (errors.length) return invalid(res, errors)
    const a = { ...withoutClass(b), tense_zone: !!(b.tense_zone || b.controlled_zone), id: uuid(), version: 1, shares: b.shares ?? [{ owner_id: state.owner.id, bp: 10000 }] }
    state.assets.push(a)
    record('asset.create', 'asset', a.id, null, assetView(a))
    return json(res, 201, assetView(a))
  }
  const a = state.assets.find((x) => x.id === m[1])
  if (!a) return json(res, 404, { type: 'http/not-found', status: 404, title: 'Introuvable.' })
  if (m[2]) {
    if (req.method === 'GET') return json(res, 200, state.diagnostics.filter((d) => d.asset_id === a.id))
    if (b.kind === 'dpe' && !b.not_required_reason && !/^[A-G]$/.test(b.result ?? '')) return invalid(res, [{ field: 'result', message: 'Classe DPE attendue : A à G.' }])
    const d = { ...b, id: uuid(), asset_id: a.id, version: 1 }
    state.diagnostics.push(d)
    return json(res, 201, d)
  }
  if (req.method === 'GET') return json(res, 200, assetView(a), { ETag: `W/"${a.version}"` })
  if (!entry.ifMatch) return json(res, 428, { type: 'http/precondition-required', status: 428 })
  if (entry.ifMatch !== `W/"${a.version}"`) return json(res, 412, { type: 'http/stale', status: 412, title: 'Version périmée.' })
  if (b.kind !== a.kind) return json(res, 409, { type: 'asset/kind-immutable', status: 409, title: 'Le type d’un bien ne peut pas être modifié.' })
  const errors = checkAsset(b)
  if (errors.length) return invalid(res, errors)
  const before = assetView(a)
  Object.assign(a, withoutClass(b), { tense_zone: !!(b.tense_zone || b.controlled_zone), version: a.version + 1 })
  record('asset.update', 'asset', a.id, before, assetView(a))
  return json(res, 200, assetView(a))
}

async function file(res, name) {
  const p = normalize(join(dist, name))
  if (!p.startsWith(dist)) return false
  try {
    const st = await stat(p)
    if (!st.isFile()) return false
  } catch {
    return false
  }
  const nonce = randomBytes(16).toString('base64')
  let data = await readFile(p)
  if (name === 'index.html') data = Buffer.from(data.toString('utf8').replace('__CSP_NONCE__', nonce))
  res.writeHead(200, {
    'Content-Type': types[extname(p)] ?? 'application/octet-stream',
    'Content-Security-Policy': csp(nonce),
    'Cache-Control': name.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(data)
  return true
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host}`)
  const path = url.pathname
  try {
    if (path === '/__mock/reset') { state = fresh(); return json(res, 200, {}) }
    if (path === '/__mock/state') { Object.assign(state, (await body(req)) ?? {}); return json(res, 200, {}) }
    if (path === '/__mock/bump') { const a = [...state.assets, ...state.tenants].find((x) => x.id === url.searchParams.get('id')); if (a) a.version += 1; return json(res, 200, a ?? {}) }
    if (path === '/__mock/requests') return json(res, 200, state.requests)
    if (path === '/bff/session') return json(res, 200, state.authenticated ? { authenticated: true, user: { sub: 'sub-test', name: 'Test', roles: [] }, csrf: state.csrf, account_security_url: state.accountSecurityUrl ?? 'https://socrate.example.test/account/security' } : { authenticated: false })
    if (path === '/bff/login') { state.requests.push({ method: 'GET', path: '/bff/login', query: url.search }); res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<p id="socrate">Socrate</p>') }
    if (path === '/bff/logout') {
      state.requests.push({ method: req.method, path, csrf: req.headers['x-csrf-token'] })
      if (req.headers['x-csrf-token'] !== state.csrf) return json(res, 403, { type: 'bff/csrf', status: 403 })
      state.authenticated = false
      res.writeHead(204); return res.end()
    }
    if (path.startsWith('/api/v1/')) return await api(req, res, path.slice('/api/v1'.length))
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 404, { status: 404 })
    const name = path === '/' ? 'index.html' : path.slice(1)
    if (await file(res, name)) return
    if (extname(name)) return json(res, 404, { status: 404 })
    await file(res, 'index.html')
  } catch (e) {
    json(res, 500, { status: 500, title: String(e) })
  }
}).listen(port, '127.0.0.1', () => console.log(`e2e server on http://127.0.0.1:${port}`))

// The archive serves a signed photo link as an image, nothing else.
createServer((req, res) => {
  if (!/^\/photo\/[0-9a-f-]+$/.test(new URL(req.url ?? '/', archive).pathname)) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' })
  res.end('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#7c3aed"/></svg>')
}).listen(archivePort, '127.0.0.1')
