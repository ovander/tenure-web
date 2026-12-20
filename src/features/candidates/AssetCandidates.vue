<script setup lang="ts">
// S22 « Candidats » of the asset hub (tenure-api RENT-SPEC-023 slice 2,
// Q-145): the owner files each candidate, with or without the asset's issued
// listing; each file lists its people and their declared income, the
// documents filed per category of the law (décret 2015-1437), what each
// person still lacks and the ratio of income to rent, with no verdict. The
// owner rejects a file or chooses it into a draft lease, or erases it at once;
// the documents are never archived and are deleted on time. Not for an
// accountant.
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import Button from 'primevue/button'
import Checkbox from 'primevue/checkbox'
import InputText from 'primevue/inputtext'
import Message from 'primevue/message'
import Select from 'primevue/select'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { ApiError } from '@/api/client'
import { t, type Key } from '@/i18n'
import { date, dayOf, money } from '@/i18n/format'
import { useSession } from '@/stores/session'
import { useLatest } from '@/lib/async'
import FormField from '@/components/FormField.vue'
import DecimalInput from '@/components/DecimalInput.vue'
import FilePicker from '@/components/FilePicker.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { getListing, type Listing } from '@/features/listing/listing'
import PersonDialog from './PersonDialog.vue'
import ChooseDialog from './ChooseDialog.vue'
import {
  addDocument, categoryLabel, createFile, decide, documentLink, documentRules, eraseFile, isOpen, listFiles, missingIncome, personName, ratio, removeDocument, removePerson,
  type CandidateFile, type Decision, type DocumentRules, type Person,
} from './candidates'

const props = defineProps<{ assetId: string }>()
const s = useSession()
const toast = useToast()
const latest = useLatest()
const files = ref<CandidateFile[] | undefined>(undefined)
const listing = ref<Listing | null>(null)
const rules = ref<DocumentRules | undefined>(undefined)
const failed = ref(false)
const selectedId = ref<string | null>(null)
const busy = ref(false)
const canWrite = computed(() => s.canWrite)
// The issued listing a new file may answer: neither a draft, which cannot
// receive candidates, nor a closed one, whose asset is let again (Graphify, #140).
const issued = computed(() => (listing.value?.state === 'issued' ? listing.value : null))
const selected = computed(() => files.value?.find((f) => f.id === selectedId.value) ?? null)
// The listing the selected file answers, when it is the one read here.
const fileListing = computed(() => (selected.value?.listing_id && issued.value?.id === selected.value.listing_id ? issued.value : null))
const openOthers = computed(() => (files.value ?? []).filter((f) => f.state === 'open' && f.id !== selectedId.value).length)

async function load(): Promise<void> {
  const token = latest.next()
  failed.value = false
  try {
    const [fs, l, r] = await Promise.all([listFiles(props.assetId), getListing(props.assetId).catch(() => null), documentRules()])
    if (!latest.isLatest(token)) return
    files.value = fs
    listing.value = l
    rules.value = r
    if (selectedId.value && !fs.some((f) => f.id === selectedId.value)) selectedId.value = null
  } catch {
    if (latest.isLatest(token)) failed.value = true
  }
}
watch(() => props.assetId, () => {
  files.value = undefined
  selectedId.value = null
  void load()
}, { immediate: true })

function failure(e: unknown): string {
  return e instanceof ApiError ? (e.problem.detail || e.problem.title || t('error.title')) : t('error.network')
}
// replace puts a file the API answered back in the list, in place.
function replace(f: CandidateFile): void {
  files.value = (files.value ?? []).map((x) => (x.id === f.id ? f : x))
}

// --- new file -----------------------------------------------------------------
const creating = ref(false)
const draft = reactive<{ label: string; withListing: boolean; rent: number | null; charges: number | null }>({ label: '', withListing: true, rent: null, charges: null })
const draftErrors = ref<Record<string, string>>({})
function startCreate(): void {
  Object.assign(draft, { label: '', withListing: !!issued.value, rent: null, charges: null })
  draftErrors.value = {}
  creating.value = true
}
async function create(): Promise<void> {
  busy.value = true
  draftErrors.value = {}
  try {
    const linked = draft.withListing && !!issued.value
    const f = await createFile(props.assetId, {
      label: draft.label.trim(),
      listing_id: linked ? issued.value?.id : undefined,
      rent_cents: linked ? undefined : (draft.rent ?? undefined),
      charges_cents: linked ? undefined : (draft.charges ?? undefined),
    })
    files.value = [f, ...(files.value ?? [])]
    selectedId.value = f.id ?? null
    creating.value = false
  } catch (e) {
    if (e instanceof ApiError) for (const x of e.problem.errors ?? []) if (x.field) draftErrors.value[x.field] = x.message ?? ''
    if (!Object.keys(draftErrors.value).length) toast.add({ severity: 'error', summary: failure(e), life: 6000 })
  } finally {
    busy.value = false
  }
}

// --- people and documents -----------------------------------------------------
const personDialog = ref<{ person?: Person } | null>(null)
const upload = reactive<Record<string, { category: string; file: File | null }>>({})
function uploadOf(p: Person): { category: string; file: File | null } {
  const id = p.id ?? ''
  // The first category the person still lacks, to file next.
  upload[id] ??= { category: missingOf(p)[0] ?? '', file: null }
  return upload[id]
}
const categories = computed(() => (rules.value?.categories ?? []).map((c) => ({ value: c.code, label: c.label })))
function missingOf(p: Person): string[] {
  return selected.value?.assessment?.people?.find((x) => x.person_id === p.id)?.missing ?? []
}
async function send(p: Person): Promise<void> {
  const u = uploadOf(p)
  if (!u.category || !u.file) return
  busy.value = true
  try {
    replace(await addDocument(p.id ?? '', u.category, u.file))
    u.file = null
    // Filed: on to the next category the person lacks (#141).
    u.category = missingOf(p)[0] ?? u.category
    toast.add({ severity: 'success', summary: t('candidate.filed'), life: 3000 })
  } catch (e) {
    toast.add({ severity: 'error', summary: failure(e), life: 6000 })
  } finally {
    busy.value = false
  }
}
async function openDocument(id: string | undefined): Promise<void> {
  try {
    const l = await documentLink(id ?? '')
    window.open(l.url, '_blank', 'noopener')
  } catch (e) {
    toast.add({ severity: 'error', summary: failure(e), life: 6000 })
  }
}
const pendingRemove = ref<{ kind: 'person' | 'document'; id: string; what: string } | null>(null)
async function confirmRemove(): Promise<void> {
  const r = pendingRemove.value
  if (!r) return
  busy.value = true
  try {
    replace(r.kind === 'person' ? await removePerson(r.id) : await removeDocument(r.id))
    pendingRemove.value = null
  } catch (e) {
    toast.add({ severity: 'error', summary: failure(e), life: 6000 })
  } finally {
    busy.value = false
  }
}

// --- decision and erasure -----------------------------------------------------
const choosing = ref(false)
const confirmReject = ref(false)
const confirmErase = ref(false)
async function reject(): Promise<void> {
  if (!selected.value) return
  busy.value = true
  try {
    const d = await decide(selected.value.id ?? '', 'reject')
    if (d.candidate) replace(d.candidate)
    confirmReject.value = false
  } catch (e) {
    toast.add({ severity: 'error', summary: failure(e), life: 6000 })
  } finally {
    busy.value = false
  }
}
const chosenLease = ref<string | null>(null)
async function chosen(d: Decision): Promise<void> {
  chosenLease.value = d.lease_id ?? null
  toast.add({ severity: 'success', summary: t('candidate.chosen'), life: 4000 })
  await load()
}
async function erase(): Promise<void> {
  if (!selected.value) return
  busy.value = true
  try {
    await eraseFile(selected.value.id ?? '')
    confirmErase.value = false
    await load()
  } catch (e) {
    toast.add({ severity: 'error', summary: failure(e), life: 6000 })
  } finally {
    busy.value = false
  }
}

// ratioText is a file's ratio, applicants only or with the guarantors; when
// an income it adds up is not entered it says whose (#141), else « — ».
function ratioText(f: CandidateFile | null | undefined, withGuarantors: boolean): string {
  const r = ratio(withGuarantors ? f?.assessment?.with_guarantors_bp : f?.assessment?.ratio_bp)
  if (r !== undefined) return t('candidate.times', { n: r.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })
  const missing = missingIncome(f, withGuarantors)
  return missing ? t(missing === 'applicant' ? 'candidate.applicantIncomeMissing' : 'candidate.guarantorIncomeMissing') : '—'
}
function stateKey(state: string | undefined): Key {
  return `candidate.state.${state ?? 'open'}` as Key
}
</script>

<template>
  <div class="space-y-4" data-test="candidates">
    <Message v-if="failed" severity="error" :closable="false">{{ t('error.network') }}</Message>
    <Skeleton v-else-if="files === undefined" height="8rem" />
    <template v-else>
      <div class="flex items-center justify-between gap-4">
        <p class="text-sm text-slate-600">{{ t('candidate.intro') }}</p>
        <Button v-if="canWrite" :label="t('candidate.new')" icon="pi pi-plus" data-test="c-new" @click="startCreate" />
      </div>

      <form v-if="creating" class="space-y-4 rounded border border-slate-200 p-4" novalidate data-test="c-create" @submit.prevent="create">
        <FormField id="c_label" :help="t('help.candidate.label')" :label="t('candidate.label')" :error="draftErrors.label">
          <InputText id="c_label" v-model="draft.label" :invalid="!!draftErrors.label" data-test="c-label" />
        </FormField>
        <label v-if="issued" class="flex items-center gap-2 text-sm">
          <Checkbox v-model="draft.withListing" binary input-id="c_with_listing" data-test="c-with-listing" />
          {{ t('candidate.withListing', { number: issued.number ?? '', rent: money((issued.rent_cents ?? 0) + (issued.charges_cents ?? 0)) }) }}
        </label>
        <div v-if="!issued || !draft.withListing" class="grid grid-cols-2 gap-4">
          <FormField id="c_rent" :help="t('help.candidate.rent')" :label="t('lease.rent')" :error="draftErrors.rent_cents">
            <DecimalInput id="c_rent" v-model="draft.rent" suffix="€" :invalid="!!draftErrors.rent_cents" data-test="c-rent" />
          </FormField>
          <FormField id="c_charges" :label="t('lease.provision')" :error="draftErrors.charges_cents">
            <DecimalInput id="c_charges" v-model="draft.charges" suffix="€" :invalid="!!draftErrors.charges_cents" data-test="c-charges" />
          </FormField>
        </div>
        <div class="flex justify-end gap-2">
          <Button :label="t('common.cancel')" severity="secondary" text @click="creating = false" />
          <Button type="submit" :label="t('candidate.create')" :loading="busy" data-test="c-create-save" />
        </div>
      </form>

      <p v-if="!files.length && !creating" class="text-sm text-slate-500" data-test="c-empty">{{ t('candidate.none') }}</p>
      <ul v-else class="divide-y divide-slate-200 rounded border border-slate-200">
        <li v-for="f in files" :key="f.id">
          <button
            type="button"
            class="flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-slate-50"
            :class="f.id === selectedId ? 'bg-emerald-50' : ''"
            :data-test="`c-row-${f.id}`"
            @click="selectedId = f.id === selectedId ? null : (f.id ?? null)"
          >
            <span class="font-medium">{{ f.label || t('candidate.erasedLabel') }}</span>
            <span class="flex items-center gap-4 text-sm text-slate-600">
              <span v-if="f.state === 'open'" :class="f.assessment?.complete ? 'text-emerald-700' : 'text-amber-700'" data-test="c-complete">
                {{ f.assessment?.complete ? t('candidate.complete') : t('candidate.incomplete') }}
              </span>
              <span v-if="f.state === 'open'" data-test="c-ratio">{{ ratioText(f, false) }}</span>
              <span class="rounded bg-slate-100 px-2 py-0.5 text-xs" data-test="c-state">{{ t(stateKey(f.state)) }}</span>
            </span>
          </button>
        </li>
      </ul>

      <section v-if="selected" class="space-y-4 rounded border border-slate-200 p-4" data-test="c-file">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 class="text-lg font-semibold">{{ selected.label || t('candidate.erasedLabel') }}</h2>
            <p class="text-sm text-slate-500">
              {{ t(stateKey(selected.state)) }}<template v-if="selected.decided_on"> · {{ t('candidate.decidedOn', { date: date(selected.decided_on) }) }}</template>
              <template v-if="selected.purged_at"> · {{ t('candidate.erasedOn', { date: dayOf(selected.purged_at) }) }}</template>
              <template v-else-if="selected.purge_after"> · {{ t('candidate.purgeAfter', { date: date(selected.purge_after) }) }}</template>
              <template v-else-if="selected.state === 'chosen' && !selected.purged_at"> · {{ t('candidate.keptUntilActivation') }}</template>
            </p>
          </div>
          <div v-if="canWrite" class="flex flex-wrap gap-2">
            <template v-if="isOpen(selected)">
              <Button :label="t('candidate.addPerson')" icon="pi pi-user-plus" severity="secondary" data-test="c-add-person" @click="personDialog = {}" />
              <Button :label="t('candidate.reject')" severity="secondary" data-test="c-reject" @click="confirmReject = true" />
              <Button :label="t('candidate.choose')" icon="pi pi-check" data-test="c-choose" @click="choosing = true" />
            </template>
            <Button v-if="!selected.purged_at" :label="t('candidate.erase')" icon="pi pi-trash" severity="danger" text data-test="c-erase" @click="confirmErase = true" />
          </div>
        </div>
        <RouterLink v-if="selected.lease_id" :to="`/leases/${selected.lease_id}`" class="text-sm text-emerald-700 hover:underline" data-test="c-lease">
          {{ t('candidate.openLease') }}
        </RouterLink>

        <div v-if="selected.state !== 'deleted' && !selected.purged_at" class="grid gap-2 text-sm md:grid-cols-3" data-test="c-assessment">
          <div>{{ t('candidate.rentTotal') }} : <strong>{{ selected.assessment?.rent_cents != null ? money(selected.assessment.rent_cents) : '—' }}</strong></div>
          <div>{{ t('candidate.ratio') }} : <strong data-test="c-ratio-detail">{{ ratioText(selected, false) }}</strong></div>
          <div>{{ t('candidate.ratioWithGuarantors') }} : <strong data-test="c-ratio-guarantors">{{ ratioText(selected, true) }}</strong></div>
          <p class="text-xs text-slate-500 md:col-span-3">{{ t('candidate.ratioNote') }}</p>
        </div>

        <p v-if="selected.purged_at" class="text-sm text-slate-500" data-test="c-erased">{{ t('candidate.erasedNote') }}</p>
        <ul v-else class="space-y-4">
          <li v-for="p in selected.people" :key="p.id" class="rounded bg-slate-50 p-3" :data-test="`c-person-${p.id}`">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span class="font-medium">{{ personName(p) }}</span>
                <span class="ml-2 text-xs text-slate-500">{{ t(`candidate.role.${p.role}` as Key) }}</span>
                <span class="ml-4 text-sm">{{ p.monthly_income_cents != null ? money(p.monthly_income_cents) + ' / ' + t('candidate.month') : t('candidate.noIncome') }}</span>
              </div>
              <div v-if="canWrite && isOpen(selected)" class="flex gap-1">
                <Button icon="pi pi-pencil" text size="small" :aria-label="t('common.edit')" @click="personDialog = { person: p }" />
                <Button
                  icon="pi pi-times" text size="small" severity="danger" :aria-label="t('candidate.removePerson')"
                  @click="pendingRemove = { kind: 'person', id: p.id ?? '', what: personName(p) }"
                />
              </div>
            </div>
            <ul class="mt-2 space-y-1 text-sm">
              <li v-for="d in p.documents" :key="d.id" class="flex items-center gap-2" data-test="c-doc">
                <span class="w-48 text-slate-600">{{ categoryLabel(rules, d.category) }}</span>
                <button type="button" class="text-emerald-700 hover:underline" @click="openDocument(d.id)">{{ t('candidate.view') }}</button>
                <Button
                  v-if="canWrite && isOpen(selected)" icon="pi pi-times" text size="small" severity="danger" :aria-label="t('candidate.removeDocument')"
                  @click="pendingRemove = { kind: 'document', id: d.id ?? '', what: categoryLabel(rules, d.category) }"
                />
              </li>
            </ul>
            <p v-if="missingOf(p).length" class="mt-2 text-xs text-amber-700" data-test="c-missing">
              {{ t('candidate.missing', { list: missingOf(p).map((c) => categoryLabel(rules, c)).join(', ') }) }}
            </p>
            <div v-if="canWrite && isOpen(selected)" class="mt-3 flex flex-wrap items-center gap-2">
              <Select
                v-model="uploadOf(p).category" :aria-label="t('candidate.categoryOf', { name: personName(p) })" :options="categories" option-label="label" option-value="value" :placeholder="t('candidate.category')"
                class="w-60" :data-test="`c-cat-${p.id}`"
              />
              <FilePicker :id="`doc-${p.id}`" v-model="uploadOf(p).file" />
              <Button
                :label="t('candidate.file')" size="small" :disabled="!uploadOf(p).category || !uploadOf(p).file" :loading="busy"
                :data-test="`c-send-${p.id}`" @click="send(p)"
              />
            </div>
          </li>
        </ul>
      </section>
    </template>

    <PersonDialog v-if="personDialog && selected" :file-id="selected.id ?? ''" :person="personDialog.person" @saved="replace" @close="personDialog = null" />
    <ChooseDialog
      v-if="choosing && selected" :file="selected" :others="openOthers" :available-on="fileListing?.available_on ?? undefined"
      :furnished="selected.listing_id ? (fileListing ? !!fileListing.furnished : undefined) : false"
      @decided="chosen" @close="choosing = false"
    />
    <ConfirmDialog v-model:visible="confirmReject" :title="t('candidate.reject')" :body="t('candidate.rejectBody')" :confirm="t('candidate.reject')" :busy="busy" @confirm="reject" />
    <ConfirmDialog v-model:visible="confirmErase" :title="t('candidate.erase')" :body="t('candidate.eraseBody')" :confirm="t('candidate.erase')" :busy="busy" @confirm="erase" />
    <ConfirmDialog
      :visible="!!pendingRemove"
      :title="t(pendingRemove?.kind === 'person' ? 'candidate.removePerson' : 'candidate.removeDocument')"
      :body="t(pendingRemove?.kind === 'person' ? 'candidate.removePersonBody' : 'candidate.removeDocumentBody', { what: pendingRemove?.what ?? '' })"
      :confirm="t(pendingRemove?.kind === 'person' ? 'candidate.removePersonConfirm' : 'candidate.remove')" :busy="busy" @update:visible="(v) => { if (!v) pendingRemove = null }" @confirm="confirmRemove"
    />
    <Message v-if="chosenLease" severity="success" :closable="true" data-test="c-chosen" @close="chosenLease = null">
      {{ t('candidate.chosenLease') }} <RouterLink :to="`/leases/${chosenLease}`" class="underline">{{ t('candidate.openLease') }}</RouterLink>
    </Message>
  </div>
</template>
