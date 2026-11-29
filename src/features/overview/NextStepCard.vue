<script setup lang="ts">
// The « Prochaine étape » card of the asset and lease overviews (RENT-FE-001
// §4c, Q-W46): the first next action, « et N autres » opening the rest, or
// « Rien à faire » with the next date. The API orders them.
import { computed, onMounted, ref, watch } from 'vue'
import Button from 'primevue/button'
import { t, type Key } from '@/i18n'
import { date } from '@/i18n/format'
import { useLatest } from '@/lib/async'
import { getNext, type NextView } from './overview'
import { itemKey as calendarKey } from '@/features/calendar/calendar'
import { useSubjects } from './subjects'
import OverviewItem from './OverviewItem.vue'

// refresh: bumped by the hub after a change that moves the next steps (a
// diagnostic saved), so the card reloads.
const props = defineProps<{ leaseId?: string; assetId?: string; refresh?: number }>()
const view = ref<NextView | null>(null)
const failed = ref(false)
const open = ref(false)
const subjects = useSubjects()
const latest = useLatest()
async function load(): Promise<void> {
  const token = latest.next()
  const q = props.leaseId ? { lease_id: props.leaseId } : { asset_id: props.assetId ?? '' }
  const v = await getNext(q).catch(() => null)
  if (!latest.isLatest(token)) return
  failed.value = v === null
  if (v) view.value = v
}
onMounted(load)
watch(() => [props.leaseId, props.assetId, props.refresh], load)
const actions = computed(() => view.value?.actions ?? [])
// What the next date is: the calendar's own words for its kind.
const nextDate = computed(() => {
  const n = view.value?.next_date
  if (!n?.on) return ''
  // No kind, or a diagnostic's expiry without its kind: the date alone.
  if (!n.kind || (n.kind === 'diagnostic_expiry' && !n.ref)) return t('next.dateOnly', { on: date(n.on) })
  const k = calendarKey({ kind: n.kind as never, ref: n.ref })
  // The calendar names a diagnostic by its kind (diag.kind.*), as its list does.
  const diagKey = `diag.kind.${n.ref}` as Key
  // A kind with no words of its own reads as tenure sends it, never as a key.
  const diagName = t(diagKey) === diagKey ? (n.ref ?? '') : t(diagKey)
  const params = n.kind === 'diagnostic_expiry' && n.ref ? { ...k.params, what: diagName } : k.params
  const what = t(k.key, params)
  // A kind the calendar has no words for shows the date alone, never a key.
  return what === k.key ? t('next.dateOnly', { on: date(n.on) }) : t('next.dateWhat', { on: date(n.on), what })
})
const shown = computed(() => (open.value ? actions.value : actions.value.slice(0, 1)))
</script>

<template>
  <!-- A failed load says so, above the steps last shown if any: they may be out of date. -->
  <p v-if="failed" class="mb-2 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800" data-test="next-step-failed">{{ t('error.network') }}</p>
  <section v-if="view" class="rounded-md border border-slate-200 bg-white" data-test="next-step">
    <h2 class="border-b border-slate-200 px-4 py-2 font-medium">{{ t('next.title') }}</h2>
    <ul v-if="actions.length" class="divide-y divide-slate-100">
      <OverviewItem v-for="(a, i) in shown" :key="`${a.kind}-${a.ref}-${i}`" :item="a" :text="subjects.text(a)" />
    </ul>
    <p v-else class="px-4 py-2 text-sm text-slate-600" data-test="next-step-none">{{ t(leaseId ? 'next.noneLease' : 'next.noneAsset') }}</p>
    <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm text-slate-600">
      <span v-if="nextDate" data-test="next-step-date">{{ nextDate }}</span>
      <Button v-if="actions.length > 1" :label="open ? t('next.less') : t('next.others', { n: actions.length - 1 })" size="small" text data-test="next-more" @click="open = !open" />
    </div>
  </section>
</template>
