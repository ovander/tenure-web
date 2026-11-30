// An asset's gallery and its listing (S21, tenure-api RENT-SPEC-023, Q-144):
// the photos go through the inventory pipeline (resized here, cleaned and
// archived there); the listing is a draft the API checks against its
// mandatory mentions, then issues into its AN PDF and exports for posting.
import { api, ApiError } from '@/api/client'
import type { Schemas } from '@/api/types'
import type { Key } from '@/i18n'

export type GalleryPhoto = Schemas['listing.PhotoView']
export type Listing = Schemas['listing.View']
export type DraftInput = Schemas['listing.DraftInput']
export type Checks = Schemas['listing.Checks']
export type Problem = Schemas['listing.Problem']
export type ListingExport = Schemas['listing.Export']
export type ChosenPhoto = Schemas['listing.ChosenPhoto']
export type ExitPhotos = Schemas['listing.ExitPhotosView']

export async function getGallery(asset: string): Promise<GalleryPhoto[]> {
  return (await api.get<GalleryPhoto[]>(`/assets/${asset}/photos`)).data
}
export async function uploadAssetPhoto(asset: string, caption: string, file: File): Promise<GalleryPhoto> {
  return (await api.upload<GalleryPhoto>(`/assets/${asset}/photos`, { caption: caption || undefined }, file)).data
}
export async function updatePhoto(p: GalleryPhoto, input: { caption: string; position: number; cover: boolean }): Promise<GalleryPhoto> {
  return (await api.put<GalleryPhoto>(`/asset-photos/${p.id}`, input, { ifMatch: p.version })).data
}
export async function removePhoto(id: string): Promise<void> {
  await api.del(`/asset-photos/${id}`)
}
// getExitPhotos is the asset's last exit inventory and its photos a listing
// may show beside the gallery (tenure-api #321).
export async function getExitPhotos(asset: string): Promise<ExitPhotos> {
  return (await api.get<ExitPhotos>(`/assets/${asset}/exit-photos`)).data
}
// exitLink is an exit photo's signed link, through its inventory.
export async function exitLink(inventory: string, id: string): Promise<{ url: string; expires_at: string }> {
  return (await api.get<{ url: string; expires_at: string }>(`/inventories/${inventory}/photos/${id}/content`)).data
}
export async function galleryLink(id: string): Promise<{ url: string; expires_at: string }> {
  return (await api.get<{ url: string; expires_at: string }>(`/asset-photos/${id}/content`)).data
}

// getListing is the asset's draft, else its last issued listing; null when
// the asset has none yet (404).
export async function getListing(asset: string): Promise<Listing | null> {
  try {
    return (await api.get<Listing>(`/assets/${asset}/listing`)).data
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}
export async function openDraft(asset: string): Promise<Listing> {
  return (await api.post<Listing>(`/assets/${asset}/listing`)).data
}
export async function saveDraft(l: Listing, input: DraftInput): Promise<Listing> {
  return (await api.put<Listing>(`/listings/${l.id}`, input, { ifMatch: l.version })).data
}
export async function issueListing(l: Listing, dryRun: boolean): Promise<Listing> {
  return (await api.post<Listing>(`/listings/${l.id}/issue`, { dry_run: dryRun }, { ifMatch: l.version })).data
}
export async function exportListing(id: string): Promise<ListingExport> {
  return (await api.get<ListingExport>(`/listings/${id}/export`)).data
}

// draftInput is what a listing's form edits, from the listing as read.
export function draftInput(l: Listing): DraftInput {
  return {
    title: l.title ?? '',
    body: l.body ?? '',
    available_on: l.available_on,
    furnished: !!l.furnished,
    rent_cents: l.rent_cents ?? 0,
    charges_cents: l.charges_cents ?? 0,
    charges_mode: l.charges_mode ?? 'provision',
    deposit_cents: l.deposit_cents ?? 0,
    photos: (l.photos ?? []).map((p) => ({ source: p.source, photo_id: p.photo_id })),
  }
}

// problemKey is the words of a mention the API names by code; a code with no
// words of its own reads as the API's detail, never as a key.
export function problemKey(code: string | undefined): Key {
  return `listing.problem.${code ?? ''}` as Key
}

// moveTo returns the gallery's photo ids with id moved to position pos.
export function moveTo(ids: string[], id: string, pos: number): string[] {
  const rest = ids.filter((x) => x !== id)
  const at = Math.min(Math.max(pos, 0), rest.length)
  return [...rest.slice(0, at), id, ...rest.slice(at)]
}

// toggleChosen adds a photo to a listing's choice, last, or takes it out.
export function toggleChosen(chosen: ChosenPhoto[], p: ChosenPhoto): ChosenPhoto[] {
  const has = chosen.some((c) => c.photo_id === p.photo_id && c.source === p.source)
  return has ? chosen.filter((c) => !(c.photo_id === p.photo_id && c.source === p.source)) : [...chosen, p]
}
