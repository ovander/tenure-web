<script setup lang="ts">
// S03 Asset hub: breadcrumb, then tabs in the URL
// (/assets/{id}/(overview|leases|photos|listing|candidates|charges|documents|activity)). Overview and
// Activity are built; the others arrive with their slices.
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import Button from 'primevue/button'
import Message from 'primevue/message'
import Skeleton from 'primevue/skeleton'
import { ApiError } from '@/api/client'
import { useAssets, assetLabel, type Asset } from './store'
import { useSession } from '@/stores/session'
import { t, type Key } from '@/i18n'
import AssetOverview from './AssetOverview.vue'
import ActivityList from '@/features/common/ActivityList.vue'
import ComingSoonPanel from '@/components/ComingSoonPanel.vue'
import AssetCalendar from '@/features/calendar/AssetCalendar.vue'
import AssetLeases from '@/features/lease/AssetLeases.vue'
import ChargesLedger from '@/features/charges/ChargesLedger.vue'
import DocumentsView from '@/features/documents/DocumentsView.vue'
import AssetLoans from '@/features/loans/AssetLoans.vue'
import AssetBIC from '@/features/bic/AssetBIC.vue'
import AssetPhotos from '@/features/listing/AssetPhotos.vue'
import AssetListing from '@/features/listing/AssetListing.vue'
import AssetCandidates from '@/features/candidates/AssetCandidates.vue'

const route = useRoute()
const store = useAssets()
const s = useSession()
const asset = ref<Asset | null>(null)
const missing = ref(false)
const id = computed(() => route.params.id as string)
const tab = computed(() => (route.params.tab as string) || 'overview')
// Audit events are readable by the owner and the accountant (tenure-api
// GuardAuditReaders; Q-W8).
const tabs = computed(() =>
  (['overview', 'leases', 'photos', 'listing', 'candidates', 'charges', 'loans', 'furnished', 'documents', 'deadlines', 'activity'] as const)
    .filter((x) => x !== 'activity' || s.role !== 'co_owner')
    // The photos and the listing are not the accountant's (tenure-api Q-144).
    // Nor the candidate files (tenure-api Q-145).
    .filter((x) => (x !== 'photos' && x !== 'listing' && x !== 'candidates') || s.role !== 'accountant')
    // The furnished tab only on a furnished asset (its BIC grid and depreciation).
    .filter((x) => x !== 'furnished' || !!asset.value?.furnished),
)

async function load(): Promise<void> {
  missing.value = false
  try {
    asset.value = await store.get(id.value)
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) missing.value = true
    else throw e
  }
}
onMounted(load)
watch(id, load)
</script>

<template>
  <section class="max-w-6xl space-y-4">
    <nav class="text-sm text-slate-500" aria-label="breadcrumb">
      <RouterLink to="/assets" class="hover:underline">{{ t('assets.title') }}</RouterLink>
      <span class="mx-2">›</span>
      <span class="text-slate-700" data-test="crumb">{{ asset ? assetLabel(asset) : '' }}</span>
    </nav>
    <Message v-if="missing" severity="warn" :closable="false" data-test="asset-missing">{{ t('hub.notFound') }}</Message>
    <Skeleton v-else-if="!asset" height="8rem" />
    <template v-else>
      <div class="flex items-start justify-between gap-4">
        <div>
          <h1 class="text-xl font-semibold" data-test="asset-title">{{ assetLabel(asset) }}</h1>
          <p class="text-sm text-slate-500">{{ t(`kind.${asset.kind}` as Key) }}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <RouterLink v-if="s.role !== 'accountant'" :to="`/assets/${asset.id}/layout`">
            <Button :label="t('layout.title')" icon="pi pi-th-large" severity="secondary" data-test="open-layout" />
          </RouterLink>
          <RouterLink v-if="s.canWrite" :to="`/assets/${asset.id}/edit`">
            <Button :label="t('common.edit')" icon="pi pi-pencil" severity="secondary" data-test="edit-asset" />
          </RouterLink>
        </div>
      </div>
      <nav class="flex gap-1 border-b border-slate-200" role="tablist">
        <RouterLink
          v-for="x in tabs"
          :key="x"
          :to="`/assets/${asset.id}/${x}`"
          role="tab"
          :aria-selected="tab === x"
          class="-mb-px border-b-2 px-4 py-2 text-sm"
          :class="tab === x ? 'border-emerald-600 font-medium text-emerald-800' : 'border-transparent text-slate-600 hover:text-slate-900'"
          :data-test="`tab-${x}`"
        >
          {{ t(`hub.${x}` as Key) }}
        </RouterLink>
      </nav>
      <AssetOverview v-if="tab === 'overview'" :asset="asset" />
      <AssetLeases v-else-if="tab === 'leases'" :asset-id="asset.id ?? ''" />
      <AssetPhotos v-else-if="tab === 'photos' && s.role !== 'accountant'" :asset-id="asset.id ?? ''" />
      <AssetListing v-else-if="tab === 'listing' && s.role !== 'accountant'" :asset-id="asset.id ?? ''" />
      <AssetCandidates v-else-if="tab === 'candidates' && s.role !== 'accountant'" :asset-id="asset.id ?? ''" />
      <ActivityList v-else-if="tab === 'activity'" entity-type="asset" :entity-id="asset.id ?? ''" />
      <ChargesLedger v-else-if="tab === 'charges'" :asset-id="asset.id ?? ''" embedded />
      <AssetLoans v-else-if="tab === 'loans'" :asset-id="asset.id ?? ''" />
      <AssetBIC v-else-if="tab === 'furnished' && asset.furnished" :asset-id="asset.id ?? ''" />
      <DocumentsView v-else-if="tab === 'documents'" :asset-id="asset.id ?? ''" embedded />
      <AssetCalendar v-else-if="tab === 'deadlines'" :asset-id="asset.id ?? ''" />
      <ComingSoonPanel v-else />
    </template>
  </section>
</template>
