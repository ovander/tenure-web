import { t, type Key } from '@/i18n'

// changedFields lists the top-level fields an audit event changed, ignoring
// the bookkeeping ones (version, timestamps).
const ignored = new Set(['version', 'created_at', 'updated_at', 'created_by', 'updated_by'])

export function changedFields(before: unknown, after: unknown): string[] {
  const b = (before ?? {}) as Record<string, unknown>
  const a = (after ?? {}) as Record<string, unknown>
  return [...new Set([...Object.keys(b), ...Object.keys(a)])]
    .filter((k) => !ignored.has(k) && JSON.stringify(b[k]) !== JSON.stringify(a[k]))
    .sort()
}

// changedLabels names the changed fields in the reader's language (ANO-10); a
// field without a label shows its key, so a new one is visible in acceptance.
export function changedLabels(before: unknown, after: unknown): string[] {
  return [...new Set(changedFields(before, after).map((k) => {
    const key = `field.${k}` as Key
    const text = t(key)
    return text === key ? k : text
  }))]
}
