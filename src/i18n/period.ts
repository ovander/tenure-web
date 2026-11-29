// periodLabel is a period key in words (#123): a month « novembre 2026 », an
// ISO week « semaine 48 de 2026 », a day « 01/11/2026 », an hourly run's day
// and hour, a year as it is; anything else as it is. Never the raw key.
import { t, type Key } from '@/i18n'
import { date } from '@/i18n/format'

export function periodLabel(p: string | null | undefined): string {
  const v = p ?? ''
  let m = /^(\d{4})-(\d{2})-(\d{2})-(\d{2})$/.exec(v)
  if (m) return t('home.runs.hour', { day: date(`${m[1]}-${m[2]}-${m[3]}`), hour: Number(m[4]) })
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return date(v)
  m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(v)
  if (m) return `${t(`month.${Number(m[2])}` as Key)} ${m[1]}`
  m = /^(\d{4})-W(\d{2})$/.exec(v)
  if (m) return t('period.week', { week: Number(m[2]), year: m[1]! })
  return v
}
