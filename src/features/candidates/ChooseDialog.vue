<script setup lang="ts">
// Chooses a candidate file (S22): its applicants become the tenants of a
// draft lease of the asset, prefilled by the API from the listing (or the
// file's rent); the owner gives what neither holds. Defaults come from the
// legal parameters and the last IRL, as on the lease form; the asset's other
// open files are rejected with it. The guarantors stay on the file: the owner
// adds a surety, with its address, on the lease.
import { onMounted, reactive, ref, watch } from 'vue'
import Dialog from '@/components/Dialog'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Button from 'primevue/button'
import Message from 'primevue/message'
import FormField from '@/components/FormField.vue'
import DayInput from '@/components/DayInput.vue'
import DecimalInput from '@/components/DecimalInput.vue'
import { useProblemForm } from '@/app/form'
import { useLatest } from '@/lib/async'
import { t, type Key } from '@/i18n'
import { latestIRL, param, type LeaseTerms as Terms, type Range } from '@/features/params/store'
import { Suggestions, firstOfNextMonth, monthOf, termFor } from '@/features/lease/defaults'
import { decide, type CandidateFile, type Decision, type LeaseTerms } from './candidates'

// furnished is the file's listing's, so the lease starts furnished when it is:
// the kind sent overrides the API's prefill (Graphify, #140).
// furnished undefined: the file's listing is not the one the screen read, so the
// kind is left to the API's prefill from it until the owner picks one (Graphify, #140).
const props = defineProps<{ file: CandidateFile; others: number; availableOn?: string; furnished?: boolean }>()
const emit = defineEmits<{ decided: [d: Decision]; close: [] }>()
const visible = ref(true)
const form = reactive<{ kind: 'unfurnished' | 'furnished' | 'mobility' | 'box' | null; start_on: string | null; term_months: number | null; due_day: number | null; irl_ref_quarter: string; irl_ref_value: number | null; revision_month: number | null }>({
  kind: props.furnished === undefined ? null : props.furnished ? 'furnished' : 'unfurnished', start_on: props.availableOn ?? firstOfNextMonth(), term_months: null, due_day: 1, irl_ref_quarter: '', irl_ref_value: null, revision_month: null,
})
const { errors, summary, busy, submit } = useProblemForm()
const kinds = (['unfurnished', 'furnished', 'mobility', 'box'] as const).map((k) => ({ value: k, label: t(`lease.kind.${k}` as Key) }))
const months = Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: new Intl.DateTimeFormat('fr-FR', { month: 'long' }).format(new Date(2024, i, 1)) }))

// Each proposed value follows its source until the owner changes the field,
// as on the lease form: the term follows the kind (and the parameters in
// force at the start), the revision month the start (Graphify, #140).
const suggest = new Suggestions<typeof form>()
const legal = { terms: undefined as Terms | undefined, mobility: undefined as Range | undefined }
function propose(): void {
  suggest.propose(form, 'term_months', termFor(form.kind ?? undefined, legal.terms, legal.mobility))
  suggest.propose(form, 'revision_month', monthOf(form.start_on))
}
// An answer for an earlier start never replaces the current one's (useLatest,
// as on the lease form; Graphify, #140).
const latestLegal = useLatest()
async function loadLegal(): Promise<void> {
  const token = latestLegal.next()
  const asOf = form.start_on ?? undefined
  const [terms, mobility] = await Promise.all([param<Terms>('lease_term_months', asOf), param<Range>('mobility_term_months', asOf)])
  if (!latestLegal.isLatest(token)) return
  Object.assign(legal, { terms, mobility })
  propose()
}
watch(() => form.kind, propose)
watch(() => form.start_on, loadLegal)

onMounted(async () => {
  const [, irl] = await Promise.all([loadLegal(), latestIRL()])
  if (!form.irl_ref_quarter && irl) {
    form.irl_ref_quarter = irl.quarter ?? ''
    form.irl_ref_value = irl.value ?? null
  }
})

async function save(): Promise<void> {
  const lease: LeaseTerms = {
    kind: form.kind ?? undefined, start_on: form.start_on ?? undefined, term_months: form.term_months ?? 0, due_day: form.due_day ?? 0,
    irl_ref_quarter: form.irl_ref_quarter.trim(), irl_ref_value: form.irl_ref_value ?? 0, revision_month: form.revision_month ?? 0,
  }
  let d: Decision | undefined
  const ok = await submit(async () => {
    d = await decide(props.file.id ?? '', 'choose', lease)
  })
  if (ok && d) {
    emit('decided', d)
    close()
  }
}
function close(): void {
  visible.value = false
  emit('close')
}
</script>

<template>
  <Dialog v-model:visible="visible" modal :header="t('candidate.chooseTitle')" class="w-[34rem]" data-test="choose-dialog" @hide="close">
    <form class="space-y-4" novalidate @submit.prevent="save">
      <p class="text-sm leading-6">{{ t('candidate.chooseBody') }}</p>
      <Message v-if="others > 0" severity="warn" :closable="false" data-test="choose-others">{{ t('candidate.chooseOthers', { n: others }) }}</Message>
      <Message v-if="summary" severity="error" :closable="false" data-test="choose-error">{{ summary }}</Message>
      <div class="grid grid-cols-2 gap-4">
        <FormField id="c_kind" :label="t('lease.kind')" :error="errors.kind">
          <Select v-model="form.kind" input-id="c_kind" :options="kinds" option-label="label" option-value="value" :placeholder="t('candidate.kindFromListing')" />
        </FormField>
        <FormField id="c_start" :label="t('lease.startOn')" :error="errors.start_on">
          <DayInput id="c_start" v-model="form.start_on" fluid />
        </FormField>
        <FormField id="c_term" :label="t('lease.term')" :error="errors.term_months">
          <InputNumber v-model="form.term_months" input-id="c_term" :min="1" :use-grouping="false" :invalid="!!errors.term_months" />
        </FormField>
        <FormField id="c_due" :label="t('lease.dueDay')" :error="errors.due_day">
          <InputNumber v-model="form.due_day" input-id="c_due" :min="1" :max="28" :use-grouping="false" :invalid="!!errors.due_day" />
        </FormField>
        <FormField id="c_irlq" :label="t('lease.irlQuarter')" :error="errors.irl_ref_quarter">
          <InputText id="c_irlq" v-model="form.irl_ref_quarter" placeholder="2025-Q2" :invalid="!!errors.irl_ref_quarter" />
        </FormField>
        <FormField id="c_irlv" :label="t('lease.irlValue')" :error="errors.irl_ref_value">
          <DecimalInput id="c_irlv" v-model="form.irl_ref_value" suffix="IRL" :invalid="!!errors.irl_ref_value" />
        </FormField>
        <FormField id="c_rev" :label="t('lease.revisionMonth')" :error="errors.revision_month">
          <Select v-model="form.revision_month" input-id="c_rev" :options="months" option-label="label" option-value="value" />
        </FormField>
      </div>
      <p class="text-xs text-slate-500">{{ t('candidate.guarantorsNote') }}</p>
      <div class="flex justify-end gap-2">
        <Button :label="t('common.cancel')" severity="secondary" text @click="close" />
        <Button type="submit" :label="t('candidate.choose')" :loading="busy" data-test="confirm-choose" />
      </div>
    </form>
  </Dialog>
</template>
