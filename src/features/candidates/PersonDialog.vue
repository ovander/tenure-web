<script setup lang="ts">
// Adds a person to a candidate file, or corrects one (S22): an applicant or a
// guarantor, with the monthly income the owner reads from their documents.
// Saved with If-Match on the person; a 412 reloads the file and says so.
import { reactive, ref } from 'vue'
import Dialog from '@/components/Dialog'
import InputText from 'primevue/inputtext'
import Select from 'primevue/select'
import Button from 'primevue/button'
import Message from 'primevue/message'
import FormField from '@/components/FormField.vue'
import DecimalInput from '@/components/DecimalInput.vue'
import { useProblemForm } from '@/app/form'
import { t } from '@/i18n'
import { addPerson, updatePerson, getFile, type CandidateFile, type Person, type PersonInput } from './candidates'

const props = defineProps<{ fileId: string; person?: Person }>()
const emit = defineEmits<{ saved: [file: CandidateFile]; close: [] }>()
const visible = ref(true)
const current = ref<Person | undefined>(props.person)
const form = reactive<{ role: 'applicant' | 'guarantor'; first_name: string; last_name: string; email: string; phone: string; income: number | null }>({
  role: 'applicant', first_name: '', last_name: '', email: '', phone: '', income: null,
})
function fill(p: Person | undefined): void {
  if (!p) return
  Object.assign(form, { role: p.role === 'guarantor' ? 'guarantor' : 'applicant', first_name: p.first_name ?? '', last_name: p.last_name ?? '',
    email: p.email ?? '', phone: p.phone ?? '', income: p.monthly_income_cents ?? null })
}
fill(current.value)
// A dialog opened on a person stays an edit: when the reload after a 412
// finds the person removed meanwhile, it says so and saves nothing, never
// adding them back (Graphify, #140).
const editing = !!props.person
const gone = ref(false)
const { errors, summary, busy, submit } = useProblemForm(async () => {
  const f = await getFile(props.fileId)
  current.value = (f.people ?? []).find((p) => p.id === current.value?.id)
  if (editing && !current.value) gone.value = true
  fill(current.value)
  emit('saved', f)
})
const roles = [
  { value: 'applicant', label: t('candidate.role.applicant') },
  { value: 'guarantor', label: t('candidate.role.guarantor') },
]

async function save(): Promise<void> {
  const body: PersonInput = {
    role: form.role, first_name: form.first_name.trim(), last_name: form.last_name.trim(), email: form.email.trim(), phone: form.phone.trim(),
    monthly_income_cents: form.income ?? undefined,
  }
  let saved: CandidateFile | undefined
  const ok = await submit(async () => {
    if (editing && !current.value) return
    saved = current.value ? await updatePerson(current.value, body) : await addPerson(props.fileId, body)
  })
  if (ok && saved) {
    emit('saved', saved)
    close()
  }
}
function close(): void {
  visible.value = false
  emit('close')
}
</script>

<template>
  <Dialog v-model:visible="visible" modal :header="editing ? t('candidate.editPerson') : t('candidate.addPerson')" class="w-[32rem]" data-test="person-dialog" @hide="close">
    <form class="space-y-4" novalidate @submit.prevent="save">
      <Message v-if="gone" severity="warn" :closable="false" data-test="person-gone">{{ t('candidate.personGone') }}</Message>
      <Message v-else-if="summary" severity="error" :closable="false">{{ summary }}</Message>
      <FormField id="p_role" :label="t('candidate.role')" :error="errors.role">
        <Select v-model="form.role" input-id="p_role" :options="roles" option-label="label" option-value="value" data-test="p-role" />
      </FormField>
      <div class="grid grid-cols-2 gap-4">
        <FormField id="p_first" :label="t('candidate.firstName')" :error="errors.first_name">
          <InputText id="p_first" v-model="form.first_name" :invalid="!!errors.first_name" data-test="p-first" />
        </FormField>
        <FormField id="p_last" :label="t('candidate.lastName')" :error="errors.last_name">
          <InputText id="p_last" v-model="form.last_name" :invalid="!!errors.last_name" data-test="p-last" />
        </FormField>
        <FormField id="p_email" :label="t('tenant.email')" :error="errors.email">
          <InputText id="p_email" v-model="form.email" type="email" :invalid="!!errors.email" />
        </FormField>
        <FormField id="p_phone" :label="t('tenant.phone')" :error="errors.phone">
          <InputText id="p_phone" v-model="form.phone" type="tel" />
        </FormField>
      </div>
      <FormField id="p_income" :help="t('help.candidate.income')" :label="t('candidate.income')" :error="errors.monthly_income_cents">
        <DecimalInput id="p_income" v-model="form.income" suffix="€" :invalid="!!errors.monthly_income_cents" data-test="p-income" />
      </FormField>
      <div class="flex justify-end gap-2">
        <Button :label="t('common.cancel')" severity="secondary" text @click="close" />
        <Button type="submit" :label="t('common.save')" :loading="busy" :disabled="gone" data-test="save-person" />
      </div>
    </form>
  </Dialog>
</template>
