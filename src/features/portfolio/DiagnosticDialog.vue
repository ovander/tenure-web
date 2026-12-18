<script setup lang="ts">
// Add or edit a diagnostic of a dwelling (RENT-SPEC-002): kind, date done,
// validity stated by the report, result (the class for a DPE), or the reason
// it is not required. The legal validity is applied by the API.
import { computed, reactive, ref, watch } from 'vue'
import Dialog from '@/components/Dialog'
import Select from 'primevue/select'
import InputText from 'primevue/inputtext'
import Button from 'primevue/button'
import Message from 'primevue/message'
import ToggleSwitch from 'primevue/toggleswitch'
import { useToast } from 'primevue/usetoast'
import FormField from '@/components/FormField.vue'
import HelpTip from '@/components/HelpTip.vue'
import DayInput from '@/components/DayInput.vue'
import DecimalInput from '@/components/DecimalInput.vue'
import { useProblemForm } from '@/app/form'
import { useAssets, type Diagnostic, type DiagnosticInput, type DiagnosticUpdate } from './store'
import { t, type Key } from '@/i18n'

// box: a box has no DPE, so no kind is proposed for it; the owner picks the
// one the lease rules ask (an ERP).
const props = defineProps<{ assetId: string; diagnostic: Diagnostic | null; box?: boolean }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const store = useAssets()
const toast = useToast()
const visible = ref(true)
const d = props.diagnostic
// form.kind is empty for a box until the owner picks one: save says so.
const form = reactive<Omit<DiagnosticInput, 'kind'> & { kind?: DiagnosticInput['kind'] }>({
  // No kind preset: « Ajouter » may be for any missing diagnostic (#123).
  kind: d?.kind,
  done_on: d?.done_on || undefined,
  valid_until: d?.valid_until || undefined,
  result: d?.result ?? '',
  // A DPE's GES class and its estimate of annual energy costs, which a
  // listing shows (tenure-api Q-144).
  ges_class: d?.ges_class ?? undefined,
  energy_cost_low_cents: d?.energy_cost_low_cents ?? undefined,
  energy_cost_high_cents: d?.energy_cost_high_cents ?? undefined,
  energy_cost_year: d?.energy_cost_year ?? undefined,
  energy_cost_year_from: d?.energy_cost_year_from ?? undefined,
  not_required_reason: d?.not_required_reason ?? '',
})
const notRequired = ref(!!d?.not_required_reason)
// A DPE is a dwelling's energy rating: a box has none to record.
const kinds = (['dpe', 'erp', 'electricity', 'gas', 'lead', 'asbestos'] as const).filter((k) => !props.box || k !== 'dpe').map((k) => ({ value: k, label: t(`diag.kind.${k}` as Key) }))
const dpeClasses = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((c) => ({ value: c, label: c }))
const isDPE = computed(() => form.kind === 'dpe')

const { errors, summary, busy, submit } = useProblemForm(async () => {
  await store.loadDiagnostics(props.assetId)
})

// A kind chosen clears its error, as the owner fixed what was asked, and the
// banner with it once no field error is left.
// A DPE of another date is another report: the GES class and estimate of
// the one it replaces are not carried over unasked (Graphify, #130).
// Back on the recorded date, it is the recorded report again: its figures
// come back, so that saving never erases them unasked (Graphify, #134).
let figuresDropped = false
watch(() => form.done_on, (on) => {
  if (!d || d.kind !== 'dpe') return
  if (on === d.done_on) {
    if (!figuresDropped) return
    figuresDropped = false
    form.ges_class = d.ges_class ?? undefined
    form.energy_cost_low_cents = d.energy_cost_low_cents ?? undefined
    form.energy_cost_high_cents = d.energy_cost_high_cents ?? undefined
    form.energy_cost_year = d.energy_cost_year ?? undefined
    form.energy_cost_year_from = d.energy_cost_year_from ?? undefined
    return
  }
  figuresDropped = true
  form.ges_class = undefined
  form.energy_cost_low_cents = undefined
  form.energy_cost_high_cents = undefined
  form.energy_cost_year = undefined
  form.energy_cost_year_from = undefined
})
// The price year is typed as text: « 2023 », or a period « 2021-2023 » as
// recent reports index their prices (#155); anything else is refused with a
// word, never cut to « 20212023 » as a number field would (#147).
const priceYears = (text: string): { from?: number; year: number } | null => {
  const m = /^(\d{4})(?:\s*[-–à]\s*(\d{4}))?$/.exec(text.trim())
  if (!m) return null
  const a = Number(m[1])
  const b = m[2] ? Number(m[2]) : a
  return a > b ? null : a < b ? { from: a, year: b } : { year: b }
}
const priceText = (from?: number, year?: number): string => (year == null ? '' : from != null && from < year ? `${from}-${year}` : String(year))
const costYear = ref(priceText(form.energy_cost_year_from ?? undefined, form.energy_cost_year ?? undefined))
watch(costYear, (v) => {
  const p = priceYears(v)
  form.energy_cost_year = p?.year
  form.energy_cost_year_from = p?.from
})
watch(() => [form.energy_cost_year, form.energy_cost_year_from] as const, ([y, f]) => {
  if (y == null && priceYears(costYear.value)) costYear.value = ''
  else if (y != null && costYear.value !== priceText(f ?? undefined, y)) costYear.value = priceText(f ?? undefined, y)
})
watch(() => form.kind, (k) => {
  if (!k || !errors.value.kind) return
  errors.value = Object.fromEntries(Object.entries(errors.value).filter(([f]) => f !== 'kind'))
  if (!Object.keys(errors.value).length) summary.value = ''
})

async function save(): Promise<void> {
  const kind = form.kind
  if (!kind) {
    await submit(async () => undefined, { kind: t('diag.kindRequired') })
    return
  }
  if (kind === 'dpe' && !notRequired.value && costYear.value.trim() !== '' && !priceYears(costYear.value)) {
    await submit(async () => undefined, { energy_cost_year: t('diag.costYearFormat') })
    return
  }
  // tenure-api keeps a DPE's GES class and estimate that an update of the
  // same report does not restate (Q-144): a figure emptied here is erased
  // explicitly (tenure-api #317). The estimate's three figures go together:
  // erased all three, or kept. Its first price year is restated with them:
  // the estimate sent without it is a single year, and tenure-api then drops
  // the stored first year (tenure-api #372). A new date is another report,
  // which starts without them.
  let clearGES = false
  let clearCost = false
  if (kind === 'dpe' && d && !notRequired.value && form.done_on === d.done_on) {
    clearGES = !!d.ges_class && !form.ges_class
    const had = d.energy_cost_low_cents != null || d.energy_cost_high_cents != null || d.energy_cost_year != null
    const emptied = [form.energy_cost_low_cents, form.energy_cost_high_cents, form.energy_cost_year].filter((v) => v == null).length
    if (had && emptied === 3) clearCost = true
    else if (had && emptied > 0) {
      const partial: Record<string, string> = {}
      if (form.energy_cost_low_cents == null) partial.energy_cost_low_cents = t('diag.costTogether')
      if (form.energy_cost_high_cents == null) partial.energy_cost_high_cents = t('diag.costTogether')
      if (form.energy_cost_year == null) partial.energy_cost_year = t('diag.costTogether')
      await submit(async () => undefined, partial)
      return
    }
  }
  const body: DiagnosticUpdate = notRequired.value
    ? { kind, not_required_reason: form.not_required_reason }
    : {
        kind, done_on: form.done_on, valid_until: form.valid_until || undefined, result: form.result || undefined,
        ...(kind === 'dpe'
          ? { ges_class: form.ges_class || undefined, energy_cost_low_cents: form.energy_cost_low_cents ?? undefined,
              energy_cost_high_cents: form.energy_cost_high_cents ?? undefined, energy_cost_year: form.energy_cost_year ?? undefined,
              energy_cost_year_from: form.energy_cost_year_from ?? undefined }
          : {}),
        ...(clearGES ? { clear_ges_class: true } : {}),
        ...(clearCost ? { clear_energy_cost: true } : {}),
      }
  const ok = await submit(() => store.saveDiagnostic(props.assetId, body, d ?? undefined))
  // The write may have gone through even when the list's reload after it
  // failed: the asset's next steps reload either way.
  emit('saved')
  if (ok) {
    toast.add({ severity: 'success', summary: t('common.saved'), life: 3000 })
    close()
  }
}
function close(): void {
  visible.value = false
  emit('close')
}
</script>

<template>
  <Dialog v-model:visible="visible" modal :header="d ? t('common.edit') : t('diag.add')" class="w-[32rem]" data-test="diagnostic-dialog" @hide="close">
    <form class="space-y-4" novalidate @submit.prevent="save">
      <Message v-if="summary" severity="error" :closable="false" data-test="diag-error">{{ summary }}</Message>
      <FormField id="diag_kind" :help="t('help.diag.kind')" :label="t('diag.kind')" :error="errors.kind">
        <Select v-model="form.kind" input-id="diag_kind" :options="kinds" option-label="label" option-value="value" :disabled="!!d" />
      </FormField>
      <div class="flex items-center gap-3">
        <ToggleSwitch v-model="notRequired" input-id="diag_not_required" />
        <label for="diag_not_required" class="text-sm font-medium">{{ t('diag.notRequired') }}</label>
        <HelpTip id="diag_not_required" :text="t('help.diag.notRequired')" />
      </div>
      <FormField v-if="notRequired" id="diag_reason" :help="t('help.diag.reason')" :label="t('diag.notRequiredReason')" :error="errors.not_required_reason">
        <InputText id="diag_reason" v-model="form.not_required_reason" :invalid="!!errors.not_required_reason" />
      </FormField>
      <template v-else>
        <div class="grid grid-cols-2 gap-4">
          <FormField id="diag_done" :help="t('help.diag.doneOn')" :label="t('diag.doneOn')" :error="errors.done_on">
            <DayInput id="diag_done" v-model="form.done_on" :invalid="!!errors.done_on" />
          </FormField>
          <FormField id="diag_valid" :help="t('help.diag.validUntil')" :label="`${t('diag.validUntil')} (${t('common.optional')})`" :error="errors.valid_until">
            <DayInput id="diag_valid" v-model="form.valid_until" />
          </FormField>
        </div>
        <FormField id="diag_result" :help="t('help.diag.result')" :label="t('diag.result')" :error="errors.result">
          <Select v-if="isDPE" v-model="form.result" input-id="diag_result" :options="dpeClasses" option-label="label" option-value="value" class="w-40" :invalid="!!errors.result" />
          <InputText v-else id="diag_result" v-model="form.result" />
        </FormField>
        <template v-if="isDPE">
          <FormField id="diag_ges" :help="t('help.diag.ges')" :label="t('diag.ges')" :error="errors.ges_class">
            <Select v-model="form.ges_class" input-id="diag_ges" :options="dpeClasses" option-label="label" option-value="value" :show-clear="true" class="w-40" :invalid="!!errors.ges_class" />
          </FormField>
          <div class="grid grid-cols-3 gap-4">
            <FormField id="diag_cost_low" :help="t('help.diag.energyCost')" :label="t('diag.costLow')" :error="errors.energy_cost_low_cents">
              <DecimalInput id="diag_cost_low" v-model="form.energy_cost_low_cents" suffix="€" :invalid="!!errors.energy_cost_low_cents" />
            </FormField>
            <FormField id="diag_cost_high" :label="t('diag.costHigh')" :error="errors.energy_cost_high_cents">
              <DecimalInput id="diag_cost_high" v-model="form.energy_cost_high_cents" suffix="€" :invalid="!!errors.energy_cost_high_cents" />
            </FormField>
            <FormField id="diag_cost_year" :label="t('diag.costYear')" :error="errors.energy_cost_year">
              <InputText id="diag_cost_year" v-model="costYear" inputmode="numeric" class="w-full" :invalid="!!errors.energy_cost_year" />
            </FormField>
          </div>
        </template>
      </template>
      <div class="flex justify-end gap-2">
        <Button :label="t('common.cancel')" severity="secondary" text @click="close" />
        <Button type="submit" :label="t('common.save')" :loading="busy" data-test="save-diagnostic" />
      </div>
    </form>
  </Dialog>
</template>
