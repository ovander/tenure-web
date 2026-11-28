// What an anomaly or a next step is about, in words: the lease's tenants and
// asset, or the asset (Q-W46). The stores are loaded by the screen.
import { useLeases, tenantName } from '@/features/lease/store'
import { useAssets, assetLabel } from '@/features/portfolio/store'
import { t, type Key } from '@/i18n'
import { money } from '@/i18n/format'
import { blockerKey, itemKey, type Action, type Anomaly } from './overview'

export function useSubjects() {
  const leases = useLeases()
  const assets = useAssets()
  function subject(a: { lease_id?: string; asset_id?: string }): string {
    const l = a.lease_id ? leases.byId[a.lease_id] : undefined
    const assetId = a.asset_id ?? l?.asset_ids?.[0]
    const asset = assetId ? assets.byId[assetId] : undefined
    const names = (l?.tenants ?? []).map((x) => tenantName(leases.tenants[x.tenant_id ?? ''])).filter(Boolean).join(', ')
    return [names, asset ? assetLabel(asset) : ''].filter(Boolean).join(' — ') || t('blocker.subject')
  }
  function job(j: string): string {
    const key = `job.${j}` as Key
    const name = t(key)
    return name === key ? j : name
  }
  function diag(k: string): string {
    const key = `diag.kind.${k}` as Key
    const name = t(key)
    return name === key ? k : name
  }
  function text(a: Anomaly | Action): string {
    const { key, params } = itemKey(a, { subject: subject(a), money, diag, job, blocker: (b) => t(blockerKey(b)) })
    return t(key, params)
  }
  async function load(): Promise<void> {
    await Promise.all([
      leases.list({ size: 100 }).catch(() => undefined),
      leases.loadTenants().catch(() => undefined),
      assets.list(1, 100).catch(() => undefined),
    ])
  }
  return { subject, text, load }
}
