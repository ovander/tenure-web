<script setup lang="ts">
// S01 Home, the month cockpit (RENT-FE-001 §4b and §4c; tenure-api Q-139,
// Q-140; Q-W46): « Bien démarrer » for an owner still setting up, the month's
// five steps, the anomalies by severity, then the next dates and the last job
// runs. The API applies every rule; nothing here computes one or writes.
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import Button from 'primevue/button'
import DataTable from 'primevue/datatable'
import Column from 'primevue/column'
import Message from 'primevue/message'
import Skeleton from 'primevue/skeleton'
import Tag from 'primevue/tag'
import { api } from '@/api/client'
import type { JobRun, Page } from '@/api/types'
import { useSession } from '@/stores/session'
import { t, type Key } from '@/i18n'
import { currentPeriod, date, money, parisToday, timestamp } from '@/i18n/format'
import { useLatest } from '@/lib/async'
import StatusTag from '@/components/StatusTag.vue'
import CalendarList from '@/features/calendar/CalendarList.vue'
import { getCalendar, type CalendarItem } from '@/features/calendar/calendar'
import { getMonth, getSetup, PERIOD, setSetupHidden, setupHidden, shiftPeriod, stepLink, type MonthView, type SetupView, type StepView } from '@/features/overview/overview'
import { useSubjects } from '@/features/overview/subjects'
import OverviewItem from '@/features/overview/OverviewItem.vue'
import { useLeases } from '@/features/lease/store'
import { nextDates, type NextDate } from './nextDates'
import SetupChecklist from '@/features/overview/SetupChecklist.vue'

const s = useSession()
const route = useRoute()
const router = useRouter()
const subjects = useSubjects()
const runs = ref<JobRun[] | null>(null)
const month = ref<MonthView | null>(null)
const setup = ref<SetupView | null>(null)
const hidden = ref(false)
const cal = ref<CalendarItem[] | null>(null)
const failed = ref(false)
// monthFailed is the latest month's load failing: the cockpit says so instead
// of loading forever, and a later success clears it.
const monthFailed = ref(false)
const latest = useLatest()

// The period is the URL's (/?period=2026-11), the current month otherwise.
const period = computed(() => {
  const q = route.query.period
  return typeof q === 'string' && PERIOD.test(q) ? q : currentPeriod()
})
function go(n: number): void {
  void router.replace({ query: { ...route.query, period: shiftPeriod(period.value, n) } })
}
function monthLabel(p: string): string {
  const [y, m] = p.split('-').map(Number)
  return `${t(`month.${m}` as Key)} ${y}`
}

async function loadMonth(): Promise<void> {
  const token = latest.next()
  month.value = null
  monthFailed.value = false
  const v = await getMonth(period.value).catch(() => null)
  if (!latest.isLatest(token)) return
  month.value = v
  monthFailed.value = v === null
}

const stateTone: Record<string, string> = { done: 'success', to_do: 'warn', waiting: 'secondary', nothing: 'secondary' }
function counts(st: StepView): string[] {
  const c = st.counts ?? {}
  const n = (k: string) => c[k] ?? 0
  switch (st.key) {
    case 'rent_calls':
      return [t('cockpit.count.rent_calls', { issued: n('issued'), billable: n('billable'), missing: n('missing') })]
    case 'payments':
      return [t('cockpit.count.payments', { received: money(n('received_cents')), called: money(n('called_cents')), paid: n('paid'), partly: n('partly_paid'), unpaid: n('unpaid'), late: n('late') })]
    case 'receipts':
      return [t('cockpit.count.receipts', { issued: n('issued'), paid: n('paid'), missing: n('missing') })]
    case 'bank':
      return [t('cockpit.count.bank', { accounts: n('accounts'), unmatched: n('unmatched'), stale: n('stale') }), ...(st.on ? [t('cockpit.count.bankLast', { on: date(st.on) })] : [])]
    default:
      return [t('cockpit.count.recovery', { arrears: n('in_arrears'), reminders: n('reminders_sent'), formal: n('formal') })]
  }
}
const anomalies = computed(() => month.value?.anomalies ?? [])
const showSetup = computed(() => !!setup.value && !setup.value.complete && !hidden.value)

function hideSetup(): void {
  setSetupHidden(s.active?.owner_id, true)
  hidden.value = true
}
function showSetupAgain(): void {
  setSetupHidden(s.active?.owner_id, false)
  hidden.value = false
}

watch(period, loadMonth)

onMounted(async () => {
  if (!s.active) {
    runs.value = []
    return
  }
  hidden.value = setupHidden(s.active.owner_id)
  await Promise.all([
    subjects.load(),
    loadMonth(),
    s.role === 'owner' ? getSetup().then((v) => (setup.value = v)).catch(() => undefined) : Promise.resolve(),
    getCalendar().then((v) => (cal.value = v.items ?? [])).catch(() => (cal.value = null)),
    api.get<Page<JobRun>>('/jobs/runs', { query: { page: 1, size: 10 } }).then((r) => (runs.value = r.data.items)).catch(() => {
      failed.value = true
      runs.value = []
    }),
  ])
})

// runPeriod is a run's period in words: a month, a day, or an hourly run's
// day and hour (YYYY-MM-DD-HH); anything else as it is.
function runPeriod(p: string | undefined): string {
  const v = p ?? ''
  let m = /^(\d{4})-(\d{2})-(\d{2})-(\d{2})$/.exec(v)
  if (m) return t('home.runs.hour', { day: date(`${m[1]}-${m[2]}-${m[3]}`), hour: Number(m[4]) })
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (m) return date(v)
  if (PERIOD.test(v)) return monthLabel(v)
  return v
}
function jobName(job: string | undefined): string {
  const key = `job.${job}` as Key
  const name = t(key)
  return name === key ? (job ?? '') : name
}
// The leases' own dates when the API's calendar cannot be read (an
// accountant, tenure-api Q-116).
const leases = useLeases()
const fallback = computed<NextDate[]>(() => (cal.value ? [] : nextDates(Object.values(leases.byId).filter((l) => l.state !== 'closed'), parisToday())))
const nextText = (d: NextDate) => t(`next.${d.kind}` as Key, { month: monthLabel(d.on.slice(0, 7)) })
function calSubject(it: CalendarItem): string {
  return subjects.subject(it)
}
</script>

<template>
  <section class="max-w-5xl space-y-6">
    <h1 class="text-xl font-semibold" data-test="welcome">{{ t('home.welcome', { name: s.displayName }) }}</h1>

    <Message v-if="!s.me?.owner && !s.active" severity="warn" :closable="false" data-test="no-profile">
      {{ t('home.noProfile') }}
      <RouterLink to="/settings/profile" class="ml-2 font-medium underline">{{ t('home.createProfile') }}</RouterLink>
    </Message>

    <template v-if="s.active">
      <Message v-if="failed" severity="error" :closable="false">{{ t('error.network') }}</Message>

      <SetupChecklist v-if="showSetup && setup" :setup="setup" @hide="hideSetup" />
      <Button v-else-if="setup && !setup.complete && hidden" :label="t('setup.show')" size="small" text data-test="setup-show" @click="showSetupAgain" />

      <div data-test="cockpit">
        <div class="mb-3 flex items-center gap-2">
          <Button icon="pi pi-chevron-left" text rounded :aria-label="t('cockpit.prev')" data-test="period-prev" @click="go(-1)" />
          <h2 class="min-w-48 text-center font-medium" data-test="period">{{ monthLabel(period) }}</h2>
          <Button icon="pi pi-chevron-right" text rounded :aria-label="t('cockpit.next')" data-test="period-next" @click="go(1)" />
        </div>
        <Message v-if="monthFailed" severity="error" :closable="false" data-test="cockpit-failed">
          {{ t('error.network') }}
          <Button :label="t('cockpit.retry')" size="small" text data-test="cockpit-retry" @click="loadMonth" />
        </Message>
        <div v-else-if="month === null" class="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" data-test="cockpit-loading">
          <Skeleton v-for="i in 5" :key="i" height="8rem" />
        </div>
        <template v-else>
          <ol class="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" data-test="steps">
            <li v-for="st in month.steps ?? []" :key="st.key" class="flex flex-col gap-2 rounded-md border border-slate-200 bg-white p-3" data-test="step" :data-key="st.key" :data-state="st.state">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="text-sm font-medium">{{ t(`cockpit.step.${st.key}` as Key) }}</h3>
                <Tag :severity="stateTone[st.state ?? 'nothing']" :value="t(`cockpit.state.${st.state ?? 'nothing'}` as Key)" data-test="step-state" />
              </div>
              <p v-for="(line, i) in counts(st)" :key="i" class="text-xs text-slate-600" data-test="step-counts">{{ line }}</p>
              <RouterLink v-if="st.state !== 'nothing'" :to="stepLink(st.key, period, anomalies)" class="mt-auto text-sm text-emerald-800 hover:underline" data-test="step-action">
                {{ t(`cockpit.action.${st.key}` as Key) }}
              </RouterLink>
            </li>
          </ol>
          <Message v-if="month.up_to_date" severity="success" :closable="false" class="mt-3" data-test="up-to-date">{{ t('cockpit.upToDate', { month: monthLabel(period) }) }}</Message>

          <h2 class="mb-2 mt-6 font-medium">{{ t('cockpit.anomalies') }}</h2>
          <ul v-if="anomalies.length" class="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white" data-test="anomalies">
            <OverviewItem v-for="(a, i) in anomalies" :key="`${a.kind}-${a.lease_id}-${a.asset_id}-${a.ref}-${a.document_id}-${i}`" :item="a" :text="subjects.text(a)" />
          </ul>
          <p v-else class="text-sm text-slate-500" data-test="anomalies-none">{{ t('cockpit.anomalies.none') }}</p>
        </template>
      </div>

      <div>
        <h2 class="mb-2 font-medium">{{ t(cal ? 'home.calendar' : 'home.next') }}</h2>
        <template v-if="cal">
          <CalendarList v-if="cal.length" :items="cal" :subject="calSubject" />
          <p v-else class="text-sm text-slate-500" data-test="calendar-none">{{ t('home.calendar.none') }}</p>
        </template>
        <ul v-else-if="fallback.length" class="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white text-sm" data-test="next">
          <li v-for="d in fallback" :key="`${d.kind}-${d.lease.id}`" class="flex flex-wrap items-center gap-x-4 px-4 py-2" data-test="next-date">
            <span class="w-24 font-mono">{{ date(d.on) }}</span>
            <span class="w-64">{{ nextText(d) }}</span>
            <RouterLink :to="`/leases/${d.lease.id}/overview`" class="text-emerald-800 hover:underline">{{ subjects.subject({ lease_id: d.lease.id }) }}</RouterLink>
          </li>
        </ul>
        <p v-else class="text-sm text-slate-500" data-test="next-none">{{ t('home.next.none') }}</p>
      </div>

      <div>
        <h2 class="mb-2 font-medium">{{ t('home.runs') }}</h2>
        <div v-if="runs === null" class="space-y-2">
          <Skeleton v-for="i in 3" :key="i" height="2rem" />
        </div>
        <DataTable v-else :value="runs" size="small" data-test="runs">
          <template #empty>{{ t('home.runs.empty') }}</template>
          <Column :header="t('home.runs.job')">
            <template #body="{ data }"><span data-test="run-job">{{ jobName(data.job) }}</span></template>
          </Column>
          <Column :header="t('home.runs.period')">
            <template #body="{ data }"><span data-test="run-period">{{ runPeriod(data.period) }}</span></template>
          </Column>
          <Column :header="t('home.runs.status')">
            <template #body="{ data }"><StatusTag :status="data.status" /></template>
          </Column>
          <Column :header="t('home.runs.finished')">
            <template #body="{ data }">{{ timestamp(data.finished_at) }}</template>
          </Column>
        </DataTable>
      </div>
    </template>
  </section>
</template>
