// A small model of tenure-api's candidate module (internal/candidate,
// RENT-SPEC-023 slice 2, Q-145): files, people, documents and decisions,
// enough for the screen's paths, not a second implementation. The
// assessment follows the API's rules: missing categories per role from
// state.params['candidate.documents'], ratios floored in basis points.
export function candidateRoutes({ state, json, invalid, uuid, record }) {
  const files = () => (state.candidates ??= [])
  const notFound = (res) => json(res, 404, { type: 'http/not-found', status: 404, title: 'Ressource introuvable.' })
  const notOpen = (res) => json(res, 409, { type: 'candidate/not-open', status: 409, title: 'Ce dossier est décidé ou effacé : il ne change plus.' })
  const rules = () => ({ ...state.params, ...state.extraParams })['candidate.documents'] ?? { categories: [], required: {} }
  const rentOf = (f) => {
    if (f.listing_id) {
      const l = (state.listings ?? []).find((x) => x.id === f.listing_id)
      return l ? (l.rent_cents ?? 0) + (l.charges_cents ?? 0) : undefined
    }
    return f.rent_cents != null ? f.rent_cents + (f.charges_cents ?? 0) : undefined
  }
  const view = (f) => {
    const people = f.people ?? []
    const a = { people: [], complete: people.some((p) => p.role === 'applicant') }
    let applicants = 0, all = 0, aKnown = true, allKnown = true
    for (const p of people) {
      const have = new Set((p.documents ?? []).map((d) => d.category))
      const missing = (rules().required[p.role] ?? []).filter((c) => !have.has(c))
      a.people.push({ person_id: p.id, role: p.role, missing, complete: !missing.length })
      if (missing.length) a.complete = false
      if (p.monthly_income_cents == null) { allKnown = false; if (p.role === 'applicant') aKnown = false; continue }
      all += p.monthly_income_cents
      if (p.role === 'applicant') applicants += p.monthly_income_cents
    }
    const rent = rentOf(f)
    // The rent is given as soon as it is known (tenure-api #340); the ratios need an applicant.
    if (rent > 0) a.rent_cents = rent
    if (people.some((p) => p.role === 'applicant') && rent > 0) {
      if (aKnown) a.ratio_bp = Math.floor((applicants * 10000) / rent)
      if (allKnown) a.with_guarantors_bp = Math.floor((all * 10000) / rent)
    }
    return { ...f, people, assessment: a }
  }
  const find = (id) => files().find((f) => f.id === id)
  const personOf = (id) => {
    for (const f of files()) { const p = (f.people ?? []).find((x) => x.id === id); if (p) return { f, p } }
    return {}
  }

  return function candidates(req, res, path, entry) {
    let m = /^\/assets\/([^/]+)\/candidates$/.exec(path)
    if (m) {
      if (req.method === 'GET') return json(res, 200, files().filter((f) => f.asset_id === m[1]).map(view))
      const b = entry.body ?? {}
      if (!b.label?.trim()) return invalid(res, [{ field: 'label', message: 'Nommez le dossier.' }])
      const f = { id: uuid(), asset_id: m[1], label: b.label.trim(), listing_id: b.listing_id, rent_cents: b.rent_cents, charges_cents: b.charges_cents, state: 'open', people: [], version: 1 }
      files().unshift(f)
      record('candidate.create', 'candidate', f.id, null, { state: 'open' })
      return json(res, 201, view(f), { ETag: `W/"${f.version}"` })
    }
    m = /^\/candidates\/([^/]+)(\/people|\/decision)?$/.exec(path)
    if (m) {
      const f = find(m[1])
      if (!f) return notFound(res)
      if (!m[2] && req.method === 'GET') return json(res, 200, view(f), { ETag: `W/"${f.version}"` })
      if (!m[2] && req.method === 'DELETE') {
        if (!f.purged_at) Object.assign(f, { label: '', people: [], rent_cents: undefined, charges_cents: undefined, purged_at: new Date().toISOString(), state: f.state === 'open' ? 'deleted' : f.state, version: f.version + 1 })
        res.writeHead(204)
        res.end()
        return true
      }
      if (f.state !== 'open') return notOpen(res)
      const b = entry.body ?? {}
      if (m[2] === '/people') {
        if (!b.last_name?.trim()) return invalid(res, [{ field: 'last_name', message: 'Le nom est obligatoire.' }])
        f.people.push({ id: uuid(), role: b.role, first_name: b.first_name ?? '', last_name: b.last_name, email: b.email ?? '', phone: b.phone ?? '', monthly_income_cents: b.monthly_income_cents, documents: [], version: 1 })
        f.version += 1
        return json(res, 201, view(f))
      }
      // decision
      const today = new Date().toISOString().slice(0, 10)
      if (b.decision === 'reject') {
        Object.assign(f, { state: 'rejected', decided_on: today, purge_after: state.purgeAfter ?? '2027-03-01', version: f.version + 1 })
        return json(res, 200, { candidate: view(f), rejected: [] })
      }
      if (!f.people.some((p) => p.role === 'applicant')) return json(res, 422, { type: 'candidate/no-applicant', status: 422, title: 'Ce dossier n’a aucun candidat locataire : il ne peut pas être retenu.' })
      if (!b.lease?.term_months) return invalid(res, [{ field: 'term_months', message: 'La durée doit être positive.' }])
      const leaseId = uuid()
      const rejected = []
      for (const o of files()) if (o.asset_id === f.asset_id && o.id !== f.id && o.state === 'open') { Object.assign(o, { state: 'rejected', decided_on: today, purge_after: state.purgeAfter ?? '2027-03-01', version: o.version + 1 }); rejected.push(o.id) }
      Object.assign(f, { state: 'chosen', decided_on: today, lease_id: leaseId, version: f.version + 1 })
      state.candidateLeases = [...(state.candidateLeases ?? []), { id: leaseId, terms: b.lease, applicants: f.people.filter((p) => p.role === 'applicant').map((p) => p.last_name) }]
      return json(res, 200, { candidate: view(f), lease_id: leaseId, rejected })
    }
    m = /^\/candidate-people\/([^/]+)(\/documents)?$/.exec(path)
    if (m) {
      const { f, p } = personOf(m[1])
      if (!p) return notFound(res)
      if (f.state !== 'open') return notOpen(res)
      if (m[2]) {
        const category = entry.body?.category
        if (!rules().categories.some((c) => c.code === category)) return json(res, 422, { type: 'candidate/category-unknown', status: 422, title: 'Cette catégorie de pièce ne peut pas être demandée à un candidat.' })
        p.documents.push({ id: uuid(), person_id: p.id, category, content_type: 'application/pdf', size_bytes: 10 })
        f.version += 1
        return json(res, 201, view(f))
      }
      if (req.method === 'DELETE') {
        f.people = f.people.filter((x) => x.id !== p.id)
        return json(res, 200, view(f))
      }
      if (entry.ifMatch !== `W/"${p.version}"`) {
        // state.removeOnStale: another user removes the person right after
        // this stale save, before the dialog reloads the file.
        if (state.removeOnStale) f.people = f.people.filter((x) => x.id !== p.id)
        return json(res, 412, { type: 'http/stale', status: 412, title: 'Version périmée.' })
      }
      Object.assign(p, entry.body ?? {}, { version: p.version + 1 })
      return json(res, 200, view(f))
    }
    m = /^\/candidate-documents\/([^/]+)(\/content)?$/.exec(path)
    if (m) {
      for (const f of files()) for (const p of f.people ?? []) {
        const d = (p.documents ?? []).find((x) => x.id === m[1])
        if (!d) continue
        if (m[2]) return json(res, 200, { url: `${state.archive}/doc/${d.id}`, expires_at: new Date(Date.now() + 600000).toISOString() })
        if (f.state !== 'open') return notOpen(res)
        p.documents = p.documents.filter((x) => x.id !== d.id)
        return json(res, 200, view(f))
      }
      return notFound(res)
    }
    return false
  }
}
