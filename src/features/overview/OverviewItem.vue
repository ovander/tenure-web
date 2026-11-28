<script setup lang="ts">
// One anomaly or next step: its severity in words (never a colour alone),
// what it is about and a link to the screen that deals with it (Q-W46).
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import Tag from 'primevue/tag'
import { t } from '@/i18n'
import { itemLink, severityKey, type Action, type Anomaly } from './overview'

const props = defineProps<{ item: Anomaly | Action; text: string }>()
const link = computed(() => itemLink(props.item))
const tone = computed(() => (props.item.severity === 'blocking' ? 'danger' : props.item.severity === 'to_watch' ? 'secondary' : 'warn'))
</script>

<template>
  <li class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm" data-test="overview-item" :data-kind="item.kind" :data-severity="item.severity">
    <Tag :severity="tone" :value="t(severityKey(item.severity))" class="w-28 justify-center" data-test="severity" />
    <RouterLink v-if="link" :to="link" class="flex-1 text-emerald-900 underline-offset-2 hover:underline" data-test="item-link">{{ text }}</RouterLink>
    <span v-else class="flex-1">{{ text }}</span>
  </li>
</template>
