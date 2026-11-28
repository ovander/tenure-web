<script setup lang="ts">
// « Bien démarrer » (RENT-FE-001 §4c, Q-W46): the owner's checklist while a
// required item is not done; « Masquer » hides it in this browser only.
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import Button from 'primevue/button'
import { t, type Key } from '@/i18n'
import { setupLink, type SetupView } from './overview'

const props = defineProps<{ setup: SetupView }>()
defineEmits<{ hide: [] }>()
const items = computed(() => props.setup.items ?? [])
</script>

<template>
  <section class="rounded-md border border-emerald-200 bg-emerald-50 p-4" data-test="setup">
    <div class="mb-3 flex items-center justify-between gap-3">
      <h2 class="font-medium">
        {{ t('setup.title') }}
        <span class="ml-2 text-sm font-normal text-slate-600" data-test="setup-progress">{{ t('setup.progress', { done: setup.done ?? 0, required: setup.required ?? 0 }) }}</span>
      </h2>
      <Button :label="t('setup.hide')" size="small" text data-test="setup-hide" @click="$emit('hide')" />
    </div>
    <ol class="space-y-1 text-sm">
      <li v-for="it in items" :key="it.key" class="flex items-center gap-2" data-test="setup-item" :data-key="it.key" :data-done="it.done ? '1' : '0'">
        <i :class="it.done ? 'pi pi-check-circle text-emerald-700' : 'pi pi-circle text-slate-400'" aria-hidden="true" />
        <span class="sr-only">{{ t(it.done ? 'cockpit.state.done' : 'cockpit.state.to_do') }}</span>
        <span v-if="it.done" class="text-slate-500 line-through">{{ t(`setup.item.${it.key}` as Key) }}</span>
        <RouterLink v-else :to="setupLink(it)" class="text-emerald-900 underline-offset-2 hover:underline" data-test="setup-link">{{ t(`setup.item.${it.key}` as Key) }}</RouterLink>
        <span v-if="it.optional" class="text-xs text-slate-500">({{ t('setup.optional') }})</span>
      </li>
    </ol>
  </section>
</template>
