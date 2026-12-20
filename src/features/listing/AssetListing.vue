<script setup lang="ts">
// S21 « Annonce » of the asset hub (tenure-api RENT-SPEC-023, Q-144): the
// draft listing and its checks named one by one, « Émettre l'annonce » once
// it is ready (the AN PDF), and the issued listing's export, its text and
// its photos, to post by hand: Tenure publishes nowhere.
import { computed, ref, watch } from 'vue'
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import InputText from 'primevue/inputtext'
import Message from 'primevue/message'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import Textarea from 'primevue/textarea'
import { useToast } from 'primevue/usetoast'
import { ApiError } from '@/api/client'
import { t } from '@/i18n'
import { date, money, timestamp } from '@/i18n/format'
import { useSession } from '@/stores/session'
import { useLatest } from '@/lib/async'
import { useSignedLinks } from './links'
import FormField from '@/components/FormField.vue'
import DecimalInput from '@/components/DecimalInput.vue'
import DayInput from '@/components/DayInput.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { download } from '@/features/lease/store'
import {
  draftInput, exitLink, exportListing, galleryLink, getExitPhotos, getGallery, getListing, issueListing, openDraft, problemKey, saveDraft, toggleChosen,
  type DraftInput, type ExitPhotos, type GalleryPhoto, type Listing, type ListingExport, type Problem,
} from './listing'

const props = defineProps<{ assetId: string }>()
const emit = defineEmits<{ changed: [] }>()
const s = useSession()
const toast = useToast()
const latest = useLatest()
const listing = ref<Listing | null | undefined>(undefined)
const gallery = ref<GalleryPhoto[]>([])
const links = useSignedLinks(galleryLink)
// The last exit inventory's photos a listing may show (tenure-api #321),
// their links through that inventory.
const exit = ref<ExitPhotos>({ photos: [] })
const exitLinks = useSignedLinks((id) => exitLink(exit.value.inventory_id ?? '', id))
const failed = ref(false)
const busy = ref(false)
const form = ref<DraftInput | null>(null)
// dirty: the form differs from the listing as saved; its checks are then
// those of the saved draft.
const dirty = ref(false)
const confirmIssue = ref(false)
const exported = ref<ListingExport | null>(null)

const draft = computed(() => (listing.value?.state === 'draft' ? listing.value : null))
const checks = computed(() => draft.value?.checks)
// The DPE's estimate as the issued listing prints it, with the years of its
// prices: one, or a period (« de 2021 à 2023 », tenure-api #372).
const energyCost = computed(() => {
  const m = checks.value?.mentions
  if (m?.energy_cost_low_cents == null || m.energy_cost_high_cents == null || !m.energy_cost_year) return ''
  const from = m.energy_cost_year_from
  const years = from && from < m.energy_cost_year ? t('listing.energyYears', { from, to: m.energy_cost_year }) : String(m.energy_cost_year)
  return t('listing.energyCost', { low: money(m.energy_cost_low_cents), high: money(m.energy_cost_high_cents), years })
})
const canWrite = computed(() => s.canWrite)
const modes = computed(() => [
  { value: 'provision', label: t('listing.mode.provision') },
  { value: 'flat', label: t('listing.mode.flat') },
])

async function load(keepForm = false): Promise<void> {
  const token = latest.next()
  failed.value = false
  try {
    // The exit photos are optional: their failure leaves the listing and
    // its gallery usable, without them (Graphify, #136).
    const [l, g, x] = await Promise.all([getListing(props.assetId), getGallery(props.assetId),
      getExitPhotos(props.assetId).catch((): ExitPhotos => ({ photos: [] }))])
    if (!latest.isLatest(token)) return
    listing.value = l
    gallery.value = g
    exit.value = x
    if (!keepForm || !form.value) {
      form.value = l?.state === 'draft' ? draftInput(l) : null
      dirty.value = false
    }
  } catch {
    if (latest.isLatest(token)) failed.value = true
  }
}
watch(() => props.assetId, () => {
  listing.value = undefined
  gallery.value = []
  exit.value = { photos: [] }
  form.value = null
  void load()
}, { immediate: true })
watch(gallery, async (ps) => {
  for (const p of ps ?? []) void links.want(p.id)
})
watch(exit, async (x) => {
  for (const p of x.photos ?? []) void exitLinks.want(p.photo_id)
})
const src = links.src

function problemText(p: Problem): string {
  const k = problemKey(p.code)
  const w = t(k)
  return w === k ? (p.detail ?? p.code ?? '') : w
}
function failure(e: unknown): string {
  return e instanceof ApiError ? (e.problem.detail || e.problem.title || t('error.title')) : t('error.network')
}

function edit(): void {
  dirty.value = true
}
// The photos chosen, by source, and their place in the listing's order.
const chosen = computed(() => form.value?.photos ?? [])
function isChosen(source: 'asset' | 'inventory', id: string | undefined): boolean {
  return !!id && chosen.value.some((p) => p.source === source && p.photo_id === id)
}
function rank(source: 'asset' | 'inventory', id: string | undefined): number {
  return chosen.value.findIndex((p) => p.source === source && p.photo_id === id) + 1
}
// Exit photos the draft holds that the last exit inventory no longer offers
// (an older inventory's): named, and taken out on demand, since the API
// refuses them on save (Graphify, #136).
const staleExit = computed(() => chosen.value.filter((p) => p.source === 'inventory' && !(exit.value.photos ?? []).some((x) => x.photo_id === p.photo_id)))
function dropStale(): void {
  if (!form.value) return
  const stale = new Set(staleExit.value.map((p) => p.photo_id))
  form.value.photos = (form.value.photos ?? []).filter((p) => !(p.source === 'inventory' && stale.has(p.photo_id)))
  edit()
}
function toggle(source: 'asset' | 'inventory', id: string | undefined): void {
  if (!form.value || !id) return
  form.value.photos = toggleChosen(form.value.photos ?? [], { source, photo_id: id })
  edit()
}

async function start(): Promise<void> {
  busy.value = true
  try {
    await openDraft(props.assetId)
    emit('changed')
  } catch (e) {
    toast.add({ severity: 'error', summary: t('listing.notOpened'), detail: failure(e), life: 6000 })
  } finally {
    busy.value = false
    await load()
  }
}

async function save(): Promise<void> {
  const l = draft.value
  if (!l || !form.value) return
  busy.value = true
  // What is sent: an edit made while the save runs stays in the form, unsaved
  // (Graphify, #130).
  const sent = JSON.stringify(form.value)
  try {
    listing.value = await saveDraft(l, JSON.parse(sent) as DraftInput)
    if (JSON.stringify(form.value) === sent) {
      form.value = draftInput(listing.value)
      dirty.value = false
    }
    emit('changed')
  } catch (e) {
    if (e instanceof ApiError && e.status === 412) {
      // Changed elsewhere: the draft reloads, what was typed stays.
      toast.add({ severity: 'warn', summary: t('listing.stale'), life: 6000 })
      await load(true)
    } else {
      toast.add({ severity: 'error', summary: t('listing.notSaved'), detail: failure(e), life: 6000 })
    }
  } finally {
    busy.value = false
  }
}

async function issue(): Promise<void> {
  const l = draft.value
  if (!l) return
  busy.value = true
  try {
    listing.value = await issueListing(l, false)
    confirmIssue.value = false
    form.value = null
    toast.add({ severity: 'success', summary: t('listing.issued', { number: listing.value.number ?? '' }), life: 5000 })
    emit('changed')
  } catch (e) {
    confirmIssue.value = false
    toast.add({ severity: 'error', summary: t('listing.notIssued'), detail: failure(e), life: 8000 })
    await load(true)
  } finally {
    busy.value = false
  }
}

async function doExport(): Promise<void> {
  const l = listing.value
  if (!l?.id) return
  busy.value = true
  try {
    exported.value = await exportListing(l.id)
  } catch (e) {
    toast.add({ severity: 'error', summary: t('listing.notExported'), detail: failure(e), life: 6000 })
  } finally {
    busy.value = false
  }
}
async function copy(): Promise<void> {
  if (!exported.value?.text) return
  try {
    await navigator.clipboard.writeText(exported.value.text)
    toast.add({ severity: 'success', summary: t('listing.copied'), life: 3000 })
  } catch {
    toast.add({ severity: 'warn', summary: t('listing.copyFailed'), life: 5000 })
  }
}
</script>

<template>
  <section class="space-y-4" data-test="listing">
    <Message v-if="failed" severity="error" :closable="false" data-test="listing-failed">{{ t('error.network') }}</Message>
    <Skeleton v-else-if="listing === undefined" height="8rem" />

    <!-- No listing yet, or the last one is closed by a lease. -->
    <div v-else-if="!listing || listing.state === 'closed'" class="rounded-md border border-slate-200 bg-white p-5" data-test="listing-none">
      <p class="text-sm text-slate-600">{{ listing ? t('listing.closed', { number: listing.number ?? '' }) : t('listing.none') }}</p>
      <Button v-if="canWrite" class="mt-3" :label="t('listing.start')" icon="pi pi-file-edit" :loading="busy" data-test="listing-start" @click="start" />
    </div>

    <!-- The issued listing: its AN, its export, a new draft. -->
    <div v-else-if="listing.state === 'issued'" class="space-y-3 rounded-md border border-slate-200 bg-white p-5" data-test="listing-issued">
      <p class="text-sm">
        <span class="font-medium" data-test="listing-number">{{ t('listing.issuedAs', { number: listing.number ?? '', on: date(listing.issued_at) }) }}</span>
      </p>
      <p class="font-medium">{{ listing.title }}</p>
      <div class="flex flex-wrap gap-2">
        <Button v-if="listing.document_id" :label="t('listing.pdf')" icon="pi pi-file-pdf" severity="secondary" data-test="listing-pdf" @click="download(listing.document_id)" />
        <Button v-if="canWrite" :label="t('listing.export')" icon="pi pi-share-alt" :loading="busy" data-test="listing-export" @click="doExport" />
        <Button v-if="canWrite" :label="t('listing.newDraft')" icon="pi pi-file-edit" severity="secondary" text :disabled="busy" data-test="listing-new" @click="start" />
      </div>
      <div v-if="exported" class="space-y-2" data-test="export">
        <Textarea :model-value="exported.text" readonly rows="12" class="w-full font-mono text-sm" :aria-label="t('listing.exportText')" data-test="export-text" />
        <div class="flex flex-wrap items-center gap-3">
          <Button :label="t('listing.copy')" icon="pi pi-copy" size="small" severity="secondary" data-test="export-copy" @click="copy" />
          <span class="text-xs text-slate-500">{{ t('listing.linksUntil', { at: timestamp(exported.expires_at) }) }}</span>
        </div>
        <ul class="flex flex-wrap gap-2">
          <li v-for="(p, i) in exported.photos" :key="p.photo_id">
            <a :href="p.url" target="_blank" rel="noopener" class="text-sm text-emerald-700 underline" data-test="export-photo">{{ p.caption || t('photos.alt', { n: i + 1 }) }}</a>
          </li>
        </ul>
      </div>
    </div>

    <!-- The draft. -->
    <div v-else-if="draft && form" class="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <form class="space-y-4 rounded-md border border-slate-200 bg-white p-5" data-test="listing-form" @submit.prevent="save" @input="edit">
        <FormField id="l_title" :label="t('listing.title')">
          <InputText id="l_title" v-model="form.title" maxlength="120" :disabled="!canWrite" data-test="l-title" />
        </FormField>
        <FormField id="l_body" :label="t('listing.body')" :hint="t('listing.bodyHint')">
          <Textarea id="l_body" v-model="form.body" rows="6" maxlength="4000" :disabled="!canWrite" data-test="l-body" />
        </FormField>
        <div class="grid gap-4 sm:grid-cols-2">
          <FormField id="l_available" :label="t('listing.availableOn')">
            <DayInput id="l_available" v-model="form.available_on" fluid :disabled="!canWrite" @update:model-value="edit" />
          </FormField>
          <label class="mt-6 flex items-center gap-2 text-sm">
            <Checkbox v-model="form.furnished" binary input-id="l_furnished" :disabled="!canWrite" data-test="l-furnished" @update:model-value="edit" />
            {{ t('listing.furnished') }}
          </label>
          <FormField id="l_rent" :label="t('listing.rent')">
            <DecimalInput id="l_rent" v-model="form.rent_cents" suffix="€" :disabled="!canWrite" @update:model-value="edit" />
          </FormField>
          <FormField id="l_charges" :label="t('listing.charges')">
            <DecimalInput id="l_charges" v-model="form.charges_cents" suffix="€" :disabled="!canWrite" @update:model-value="edit" />
          </FormField>
          <FormField id="l_mode" :label="t('listing.mode')">
            <Select v-model="form.charges_mode" input-id="l_mode" :options="modes" option-label="label" option-value="value" :disabled="!canWrite" data-test="l-mode" @update:model-value="edit" />
          </FormField>
          <FormField id="l_deposit" :label="t('listing.deposit')">
            <DecimalInput id="l_deposit" v-model="form.deposit_cents" suffix="€" :disabled="!canWrite" @update:model-value="edit" />
          </FormField>
        </div>
        <div>
          <p class="mb-2 text-sm font-medium">{{ t('listing.photos') }}</p>
          <p v-if="!gallery.length" class="text-sm text-slate-500" data-test="l-no-photos">{{ t('listing.noPhotos') }}</p>
          <ul v-else class="flex flex-wrap gap-2">
            <li v-for="p in gallery" :key="p.id">
              <button
                type="button" class="relative h-20 w-28 overflow-hidden rounded border-2" :class="isChosen('asset', p.id) ? 'border-emerald-600' : 'border-transparent opacity-60'"
                :aria-pressed="isChosen('asset', p.id)" :aria-label="p.caption || t('listing.photo')" :disabled="!canWrite" data-test="l-photo" @click="toggle('asset', p.id)"
              >
                <img v-if="src(p.id)" :src="src(p.id)" alt="" class="h-full w-full object-cover" @error="links.failed(p.id)" @load="links.loaded(p.id)" />
                <span v-if="isChosen('asset', p.id)" class="absolute right-1 top-1 rounded bg-emerald-600 px-1 text-xs text-white">{{ rank('asset', p.id) }}</span>
              </button>
            </li>
          </ul>
          <p v-if="staleExit.length" class="mt-2 text-xs text-orange-700" data-test="l-exit-stale">
            {{ t('listing.exitStale', { n: staleExit.length }) }}
            <Button v-if="canWrite" :label="t('listing.exitStaleDrop')" size="small" text data-test="l-exit-stale-drop" @click="dropStale" />
          </p>
          <template v-if="exit.photos?.length">
            <p class="mb-2 mt-3 text-sm font-medium" data-test="l-exit-title">{{ t('listing.exitTitle', { date: exit.done_on ? date(exit.done_on) : '' }) }}</p>
            <ul class="flex flex-wrap gap-2">
              <li v-for="p in exit.photos" :key="p.photo_id" class="w-28">
                <button
                  type="button" class="relative h-20 w-28 overflow-hidden rounded border-2" :class="isChosen('inventory', p.photo_id) ? 'border-emerald-600' : 'border-transparent opacity-60'"
                  :aria-pressed="isChosen('inventory', p.photo_id)" :aria-label="t('listing.exitPhoto', { room: p.room ?? '', item: p.item ?? '' })" :disabled="!canWrite" data-test="l-exit-photo"
                  @click="toggle('inventory', p.photo_id)"
                >
                  <img v-if="exitLinks.src(p.photo_id)" :src="exitLinks.src(p.photo_id)" alt="" class="h-full w-full object-cover" data-test="l-exit-img" @error="exitLinks.failed(p.photo_id)" @load="exitLinks.loaded(p.photo_id)" />
                  <span v-if="isChosen('inventory', p.photo_id)" class="absolute right-1 top-1 rounded bg-emerald-600 px-1 text-xs text-white" data-test="l-exit-rank">{{ rank('inventory', p.photo_id) }}</span>
                </button>
                <p class="truncate text-xs text-slate-600" :title="`${p.room} · ${p.item}`">{{ p.room }} · {{ p.item }}</p>
              </li>
            </ul>
          </template>
        </div>
        <div v-if="canWrite" class="flex flex-wrap gap-2">
          <Button type="submit" :label="t('common.save')" :loading="busy" :disabled="!dirty" data-test="l-save" />
          <Button
            type="button" :label="t('listing.issue')" icon="pi pi-send" severity="success" :disabled="busy || dirty || !checks?.ready"
            data-test="l-issue" @click="confirmIssue = true"
          />
        </div>
        <p v-if="dirty" class="text-xs text-amber-700" data-test="l-dirty">{{ t('listing.saveFirst') }}</p>
      </form>

      <aside class="space-y-3" data-test="listing-checks">
        <div class="rounded-md border border-slate-200 bg-white p-4">
          <h2 class="mb-2 font-medium">{{ t('listing.checks') }}</h2>
          <p v-if="checks?.forbidden" class="mb-2 text-sm text-red-700" data-test="check-forbidden">{{ problemText(checks.forbidden) }}</p>
          <p v-if="checks?.ready" class="text-sm text-emerald-700" data-test="check-ready">{{ t('listing.ready') }}</p>
          <ul v-else class="list-disc space-y-1 pl-5 text-sm text-slate-700">
            <li v-for="m in checks?.missing ?? []" :key="m.code" :data-code="m.code" data-test="check-missing">{{ problemText(m) }}</li>
          </ul>
          <ul v-if="checks?.warnings?.length" class="mt-2 space-y-1 text-sm text-amber-800">
            <li v-for="w in checks.warnings" :key="w.code" data-test="check-warning">{{ problemText(w) }}</li>
          </ul>
        </div>
        <div v-if="checks?.mentions" class="rounded-md border border-slate-200 bg-white p-4 text-sm" data-test="mentions">
          <h2 class="mb-2 font-medium">{{ t('listing.mentions') }}</h2>
          <p>{{ t('listing.total', { amount: money(checks.mentions.total_cents ?? 0) }) }}</p>
          <p v-if="checks.mentions.deposit_cap_cents != null">{{ t('listing.depositCap', { amount: money(checks.mentions.deposit_cap_cents) }) }}</p>
          <p v-if="checks.mentions.energy_class" data-test="mention-dpe">{{ t('listing.dpe', { energy: checks.mentions.energy_class, ges: checks.mentions.ges_class ?? '—' }) }}</p>
          <p v-if="energyCost" data-test="mention-energy-cost">{{ energyCost }}</p>
          <p v-if="checks.mentions.excessive_wording" class="font-medium">{{ checks.mentions.excessive_wording }}</p>
          <p v-if="checks.mentions.reference_rent_max_cents != null">{{ t('listing.ceiling', { amount: money(checks.mentions.reference_rent_max_cents) }) }}</p>
          <p v-if="checks.mentions.relocation_limit_cents != null">{{ t('listing.relocation', { amount: money(checks.mentions.relocation_limit_cents) }) }}</p>
        </div>
      </aside>
    </div>

    <ConfirmDialog v-model:visible="confirmIssue" :title="t('listing.issueTitle')" :body="t('listing.issueText')" :confirm="t('listing.issue')" :busy="busy" @confirm="issue" />
  </section>
</template>
