// A small model of tenure-api's listing module (internal/listing, RENT-SPEC-023,
// Q-144): the asset's gallery and its listing, enough for the screens' paths,
// not a second implementation. The checks are the API's to compute: a test
// sets state.listingChecks; absent, a draft lacks what it has not filled.
export function listingRoutes({ state, json, invalid, uuid, record }) {
  const photosOf = (asset) => (state.assetPhotos ??= []).filter((p) => p.asset_id === asset && !p.removed).sort((a, b) => a.position - b.position)
  const renumber = (asset, ids) => ids.forEach((id, i) => { const p = state.assetPhotos.find((x) => x.id === id); if (p.position !== i) { p.position = i; p.version += 1 } })
  const checksOf = (l) => {
    if (state.listingChecks) return state.listingChecks
    const missing = []
    if (!l.title) missing.push({ code: 'title', detail: 'Donnez un titre à l’annonce.' })
    if (!l.body) missing.push({ code: 'body', detail: 'Rédigez le texte de l’annonce.' })
    if (!l.available_on) missing.push({ code: 'available_on', detail: 'Indiquez la date de disponibilité du logement.' })
    if (!l.rent_cents) missing.push({ code: 'rent', detail: 'Indiquez le loyer hors charges.' })
    return { ready: !missing.length, missing, warnings: [], mentions: { total_cents: (l.rent_cents ?? 0) + (l.charges_cents ?? 0), rent_controlled: false } }
  }
  const view = (l) => (l.state === 'draft' ? { ...l, checks: checksOf(l) } : l)
  const stale = (res) => json(res, 412, { type: 'http/stale', status: 412, title: 'Version périmée.' })

  return function listing(req, res, path, entry) {
    let m = /^\/assets\/([^/]+)\/photos$/.exec(path)
    if (m) {
      if (req.method === 'GET') return json(res, 200, photosOf(m[1]))
      if (req.method === 'POST') {
        if (state.photoUploadFails) return json(res, 422, { type: 'document/infected', status: 422, title: 'Le fichier contient un virus.' })
        const ps = photosOf(m[1])
        const p = { id: uuid(), asset_id: m[1], sha256: 'a'.repeat(64), width: 4, height: 3, caption: entry.body?.caption ?? '', position: ps.length, cover: !ps.some((x) => x.cover), version: 1 }
        state.assetPhotos.push(p)
        record('asset.photo.add', 'asset', m[1], null, p)
        return json(res, 201, p, { ETag: `W/"${p.version}"` })
      }
    }
    // The last exit inventory's photos a listing may show (tenure-api #321):
    // state.exitPhotos[asset], and their signed links through the inventory.
    m = /^\/assets\/([^/]+)\/exit-photos$/.exec(path)
    if (m) return json(res, 200, state.exitPhotos?.[m[1]] ?? { photos: [] })
    m = /^\/inventories\/([^/]+)\/photos\/([^/]+)\/content$/.exec(path)
    if (m && Object.values(state.exitPhotos ?? {}).some((x) => x.inventory_id === m[1] && x.photos.some((p) => p.photo_id === m[2]))) {
      return json(res, 200, { url: `${state.archive}/photo/${m[2]}`, expires_at: new Date(Date.now() + 600000).toISOString() })
    }
    m = /^\/asset-photos\/([^/]+)(\/content)?$/.exec(path)
    if (m) {
      const p = (state.assetPhotos ?? []).find((x) => x.id === m[1] && !x.removed)
      if (!p) return json(res, 404, { type: 'http/not-found', status: 404, title: 'Ressource introuvable.' })
      if (m[2]) return json(res, 200, { url: `${state.archive}/photo/${p.id}`, expires_at: new Date(Date.now() + 600000).toISOString() })
      if (req.method === 'DELETE') {
        p.removed = true
        renumber(p.asset_id, photosOf(p.asset_id).map((x) => x.id))
        for (const l of state.listings ?? []) if (l.asset_id === p.asset_id && l.state === 'draft') l.photos = l.photos.filter((x) => x.photo_id !== p.id)
        res.writeHead(204)
        res.end()
        return true
      }
      if (req.method === 'PUT') {
        if (entry.ifMatch !== `W/"${p.version}"`) return stale(res)
        const b = entry.body ?? {}
        if ((b.caption ?? '').length > 200) return invalid(res, [{ field: 'caption', message: 'La légende tient en 200 caractères.' }])
        if (b.cover && !p.cover) for (const o of photosOf(p.asset_id)) if (o.cover) { o.cover = false; o.version += 1 }
        const ids = photosOf(p.asset_id).map((x) => x.id).filter((x) => x !== p.id)
        const at = Math.min(Math.max(b.position ?? p.position, 0), ids.length)
        renumber(p.asset_id, [...ids.slice(0, at), p.id, ...ids.slice(at)])
        Object.assign(p, { caption: b.caption ?? '', cover: !!b.cover, position: at, version: p.version + 1 })
        return json(res, 200, p, { ETag: `W/"${p.version}"` })
      }
    }
    m = /^\/assets\/([^/]+)\/listing$/.exec(path)
    if (m) {
      const all = (state.listings ??= []).filter((l) => l.asset_id === m[1])
      const cur = all.find((l) => l.state === 'draft') ?? all.at(-1)
      if (req.method === 'GET') return cur ? json(res, 200, view(cur), { ETag: `W/"${cur.version}"` }) : json(res, 404, { type: 'http/not-found', status: 404, title: 'Ressource introuvable.' })
      if (req.method === 'POST') {
        if (cur?.state === 'draft') return json(res, 200, view(cur))
        const a = state.assets.find((x) => x.id === m[1])
        const l = { id: uuid(), asset_id: m[1], state: 'draft', title: '', body: '', furnished: !!a?.furnished, rent_cents: 0, charges_cents: 0, charges_mode: 'provision', deposit_cents: 0,
          photos: photosOf(m[1]).map((p) => ({ source: 'asset', photo_id: p.id })), version: 1 }
        state.listings.push(l)
        record('listing.create', 'asset', m[1], null, l)
        return json(res, 201, view(l), { ETag: `W/"${l.version}"` })
      }
    }
    m = /^\/listings\/([^/]+)(\/issue|\/export)?$/.exec(path)
    if (m) {
      const l = (state.listings ?? []).find((x) => x.id === m[1])
      if (!l) return json(res, 404, { type: 'http/not-found', status: 404, title: 'Ressource introuvable.' })
      if (m[2] === '/export') {
        if (l.state === 'draft') return json(res, 409, { type: 'listing/not-issued', status: 409, title: 'Seule une annonce émise s’exporte.' })
        return json(res, 200, { number: l.number, title: l.title, text: `${l.title}\n\n${l.body}\n\nLoyer : ${(l.rent_cents / 100).toFixed(2).replace('.', ',')} € par mois hors charges.`,
          photos: l.photos.map((p) => ({ source: p.source, photo_id: p.photo_id, caption: '', url: `${state.archive}/photo/${p.photo_id}` })), expires_at: new Date(Date.now() + 600000).toISOString() })
      }
      if (l.state !== 'draft') return json(res, 409, { type: 'listing/not-draft', status: 409, title: 'Cette annonce est émise : elle ne change plus. Créez-en un nouveau brouillon.' })
      if (entry.ifMatch !== `W/"${l.version}"`) return stale(res)
      if (m[2] === '/issue') {
        const c = checksOf(l)
        if (c.forbidden) return json(res, 409, { type: 'listing/dpe-forbidden', status: 409, title: 'Ce logement ne peut pas être loué à cette date.', detail: c.forbidden.detail })
        if (!c.ready) return json(res, 409, { type: 'listing/mentions-missing', status: 409, title: 'Des mentions obligatoires manquent à l’annonce.', detail: c.missing.map((x) => x.code).join(', ') })
        if (entry.body?.dry_run) return json(res, 200, view(l))
        const doc = uuid()
        Object.assign(l, { state: 'issued', number: `AN-${l.asset_id.slice(-8).toUpperCase()}-2026-0001`, document_id: doc, issued_at: new Date().toISOString(), version: l.version + 1 })
        state.archiveDocs = { ...(state.archiveDocs ?? {}), [doc]: true }
        record('listing.issue', 'asset', l.asset_id, null, l)
        return json(res, 200, l, { ETag: `W/"${l.version}"` })
      }
      if (req.method === 'PUT') {
        const b = entry.body ?? {}
        for (const p of b.photos ?? []) if (p.source === 'asset' && !photosOf(l.asset_id).some((x) => x.id === p.photo_id))
          return json(res, 422, { type: 'listing/photo-unknown', status: 422, title: 'Une photo choisie n’est ni dans la galerie du bien ni dans son dernier état des lieux de sortie.' })
        Object.assign(l, { title: b.title ?? '', body: b.body ?? '', available_on: b.available_on, furnished: !!b.furnished, rent_cents: b.rent_cents ?? 0, charges_cents: b.charges_cents ?? 0,
          charges_mode: b.charges_mode ?? 'provision', deposit_cents: b.deposit_cents ?? 0, photos: b.photos ?? [], version: l.version + 1 })
        record('listing.update', 'asset', l.asset_id, null, l)
        return json(res, 200, view(l), { ETag: `W/"${l.version}"` })
      }
    }
    return false
  }
}
