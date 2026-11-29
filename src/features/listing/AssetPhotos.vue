<script setup lang="ts">
// S21 « Photos » of the asset hub (tenure-api RENT-SPEC-023, Q-144): the
// gallery, photos added one by one (resized here, scanned and stripped of
// their metadata there), captioned, ordered, one as the cover, removed.
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import Button from 'primevue/button'
import InputText from 'primevue/inputtext'
import Message from 'primevue/message'
import Skeleton from 'primevue/skeleton'
import { useToast } from 'primevue/usetoast'
import { ApiError } from '@/api/client'
import { t } from '@/i18n'
import { useSession } from '@/stores/session'
import { useLatest } from '@/lib/async'
import { resize } from '@/features/inventory/capture'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { galleryLink, getGallery, moveTo, removePhoto, updatePhoto, uploadAssetPhoto, type GalleryPhoto } from './listing'

const props = defineProps<{ assetId: string }>()
const s = useSession()
const toast = useToast()
const latest = useLatest()
const photos = ref<GalleryPhoto[] | null>(null)
const failed = ref(false)
const busy = ref(false)
const links = reactive<Record<string, string>>({})
const captions = reactive<Record<string, string>>({})
const removing = ref<GalleryPhoto | null>(null)
const confirming = computed({ get: () => removing.value !== null, set: (v: boolean) => { if (!v) removing.value = null } })
const canWrite = computed(() => s.canWrite)

async function load(): Promise<void> {
  const token = latest.next()
  failed.value = false
  try {
    const v = await getGallery(props.assetId)
    if (!latest.isLatest(token)) return
    photos.value = v
    for (const p of v) if (p.id) captions[p.id] = p.caption ?? ''
  } catch {
    if (latest.isLatest(token)) failed.value = true
  }
}
watch(() => props.assetId, load, { immediate: true })

// Each photo gets its 10-minute signed link once.
watch(photos, async (ps) => {
  for (const p of ps ?? []) {
    if (!p.id || links[p.id]) continue
    links[p.id] = 'loading'
    try {
      links[p.id] = (await galleryLink(p.id)).url
    } catch {
      delete links[p.id]
    }
  }
})
function src(id: string | undefined): string | undefined {
  const l = id ? links[id] : undefined
  return l && l !== 'loading' ? l : undefined
}

function problem(e: unknown): string {
  return e instanceof ApiError ? (e.problem.detail || e.problem.title || t('error.title')) : t('error.network')
}

async function add(ev: Event): Promise<void> {
  const input = ev.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  busy.value = true
  try {
    for (const f of files) {
      let small: File
      try {
        small = await resize(f)
      } catch {
        toast.add({ severity: 'error', summary: t('inventory.photoUnreadable'), life: 5000 })
        continue
      }
      try {
        await uploadAssetPhoto(props.assetId, '', small)
      } catch (e) {
        toast.add({ severity: 'error', summary: t('photos.notAdded'), detail: problem(e), life: 6000 })
      }
    }
  } finally {
    busy.value = false
    await load()
  }
}

async function change(p: GalleryPhoto, input: { caption?: string; position?: number; cover?: boolean }): Promise<void> {
  busy.value = true
  try {
    await updatePhoto(p, { caption: input.caption ?? p.caption ?? '', position: input.position ?? p.position ?? 0, cover: input.cover ?? !!p.cover })
  } catch (e) {
    // A 412: someone else changed it; the gallery reloads.
    toast.add({ severity: 'error', summary: t('photos.notSaved'), detail: problem(e), life: 6000 })
  } finally {
    busy.value = false
    await load()
  }
}
function saveCaption(p: GalleryPhoto): void {
  // Enter saves, then the field disabled by the save blurs: one save only.
  if (busy.value || !p.id || (captions[p.id] ?? '') === (p.caption ?? '')) return
  void change(p, { caption: captions[p.id] })
}
function move(p: GalleryPhoto, by: number): void {
  const ids = (photos.value ?? []).map((x) => x.id ?? '')
  const pos = ids.indexOf(p.id ?? '') + by
  if (pos < 0 || pos >= ids.length) return
  void change(p, { position: moveTo(ids, p.id ?? '', pos).indexOf(p.id ?? '') })
}
async function remove(): Promise<void> {
  const p = removing.value
  removing.value = null
  if (!p?.id) return
  busy.value = true
  try {
    await removePhoto(p.id)
  } catch (e) {
    toast.add({ severity: 'error', summary: t('photos.notRemoved'), detail: problem(e), life: 6000 })
  } finally {
    busy.value = false
    await load()
  }
}
onBeforeUnmount(() => latest.next())
</script>

<template>
  <section class="space-y-4" data-test="gallery">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm text-slate-600">{{ t('photos.intro') }}</p>
      <label v-if="canWrite" class="p-button p-component cursor-pointer" :class="{ 'p-disabled': busy }" data-test="add-photo">
        <span class="pi pi-camera mr-2" />{{ t('photos.add') }}
        <input type="file" accept="image/jpeg,image/png" multiple capture="environment" class="hidden" :disabled="busy" data-test="photo-input" @change="add" />
      </label>
    </div>
    <Message v-if="failed" severity="error" :closable="false" data-test="gallery-failed">{{ t('error.network') }}</Message>
    <Skeleton v-else-if="!photos" height="8rem" />
    <p v-else-if="!photos.length" class="rounded-md border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500" data-test="gallery-empty">{{ t('photos.empty') }}</p>
    <ul v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <li v-for="(p, i) in photos" :key="p.id" class="rounded-md border border-slate-200 bg-white" data-test="gallery-photo">
        <div class="relative aspect-[4/3] overflow-hidden rounded-t-md bg-slate-100">
          <img v-if="src(p.id)" :src="src(p.id)" :alt="p.caption || t('photos.alt', { n: i + 1 })" class="h-full w-full object-cover" data-test="gallery-img" />
          <span v-if="p.cover" class="absolute left-2 top-2 rounded bg-emerald-600 px-2 py-0.5 text-xs text-white" data-test="cover-badge">{{ t('photos.cover') }}</span>
        </div>
        <div class="space-y-2 p-3">
          <InputText
            v-if="canWrite && p.id" v-model="captions[p.id]" :placeholder="t('photos.caption')" maxlength="200" class="w-full" :disabled="busy"
            :aria-label="t('photos.caption')" data-test="photo-caption" @blur="saveCaption(p)" @keyup.enter="saveCaption(p)"
          />
          <p v-else class="text-sm text-slate-700">{{ p.caption }}</p>
          <div v-if="canWrite" class="flex flex-wrap gap-1">
            <Button icon="pi pi-arrow-left" size="small" text :disabled="busy || i === 0" :aria-label="t('photos.before')" data-test="photo-before" @click="move(p, -1)" />
            <Button icon="pi pi-arrow-right" size="small" text :disabled="busy || i === photos.length - 1" :aria-label="t('photos.after')" data-test="photo-after" @click="move(p, 1)" />
            <Button v-if="!p.cover" :label="t('photos.makeCover')" size="small" text :disabled="busy" data-test="photo-cover" @click="change(p, { cover: true })" />
            <Button :label="t('photos.remove')" size="small" text severity="danger" :disabled="busy" data-test="photo-remove" @click="removing = p" />
          </div>
        </div>
      </li>
    </ul>
    <ConfirmDialog
      v-model:visible="confirming" :title="t('photos.removeTitle')" :body="t('photos.removeText')" :confirm="t('photos.remove')" :busy="busy"
      @confirm="remove"
    />
  </section>
</template>
