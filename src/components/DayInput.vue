<script setup lang="ts">
// A calendar day as YYYY-MM-DD, picked and shown « 31/01/2026 », without a
// time zone shift.
import { computed } from 'vue'
import DatePicker from 'primevue/datepicker'
import { isoDay, localDay } from '@/i18n/format'

const model = defineModel<string | null | undefined>()
// fluid: the field takes its column's width (a dialog's two-column grid).
defineProps<{ id: string; invalid?: boolean; disabled?: boolean; fluid?: boolean }>()

const value = computed<Date | null>({
  get: () => localDay(model.value),
  set: (d) => (model.value = isoDay(d) ?? null),
})
</script>

<template>
  <!-- max-w-full and a shrinkable input: in a narrow column (a dialog's grid) the field and its calendar button stay inside it (Q-W48). -->
  <DatePicker v-model="value" :input-id="id" date-format="dd/mm/yy" show-icon show-button-bar :invalid="invalid" :disabled="disabled" :fluid="fluid" class="max-w-full" input-class="min-w-0" />
</template>
