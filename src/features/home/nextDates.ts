// The leases' next dates, read from the leases themselves (RENT-FE-001 §3
// S01): the fallback of S01's next dates when the API's calendar cannot be
// read (an accountant, tenure-api Q-116). The rest of S01 is the month
// cockpit, served by the API (Q-W46). Pure functions: the view passes today.
import type { Lease } from '@/features/lease/store'

export type NextKind = 'notice_end' | 'term_end' | 'revision'

export interface NextDate {
  on: string
  kind: NextKind
  lease: Lease
}

// nextDates lists the leases' next dates from today on, soonest first: the
// end of a notice, the end of the current term (renewed tacitly, except a
// mobility lease, which ends), the month of the next IRL revision. Only what
// the lease itself states: no legal delay is added here.
export function nextDates(leases: Lease[], today: string, limit = 6): NextDate[] {
  const out: NextDate[] = []
  const month = today.slice(0, 7)
  for (const l of leases) {
    if (l.state === 'notice' && l.end_on && l.end_on >= today) out.push({ on: l.end_on, kind: 'notice_end', lease: l })
    if (l.state !== 'active' || !l.start_on) continue
    const term = l.term_months ?? 0
    if (term > 0) {
      let k = 1
      let end = termEnd(l.start_on, term * k)
      while (end < today && l.kind !== 'mobility' && k < 100) end = termEnd(l.start_on, term * ++k)
      if (end >= today) out.push({ on: end, kind: 'term_end', lease: l })
    }
    const rm = l.revision_month ?? 0
    if (l.irl_ref_quarter && rm >= 1 && rm <= 12) {
      let y = Number(month.slice(0, 4))
      if (rm < Number(month.slice(5, 7))) y++
      let on = `${y}-${String(rm).padStart(2, '0')}-01`
      if (on <= l.start_on) on = `${y + 1}-${String(rm).padStart(2, '0')}-01`
      out.push({ on, kind: 'revision', lease: l })
    }
  }
  return out.sort((a, b) => a.on.localeCompare(b.on)).slice(0, limit)
}

// termEnd is the last day of a term of n months from start: the day before
// the same day n months later (or the month's last day when it has none).
export function termEnd(start: string, months: number): string {
  const [y = 0, m = 1, d = 1] = start.split('-').map(Number)
  const total = (m - 1) + months
  const ty = y + Math.floor(total / 12)
  const tm = (total % 12) + 1
  const day = Math.min(d, daysInMonth(`${ty}-${String(tm).padStart(2, '0')}`))
  const t = new Date(Date.UTC(ty, tm - 1, day) - 86400000)
  return t.toISOString().slice(0, 10)
}

function daysInMonth(period: string): number {
  const [y = 0, m = 1] = period.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}
