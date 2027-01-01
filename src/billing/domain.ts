export type BillingCadence = 'monthly' | 'annual'
export type BillingState = 'trialing' | 'active' | 'past_due' | 'canceling' | 'canceled' | 'expired'

export interface BillingSnapshot {
  planId: string
  cadence: BillingCadence
  state: BillingState
  credits: number
  currentPeriodEnd: number | null
  cancelAtPeriodEnd: boolean
  provider: string | null
  updatedAt: number
}

export interface BillingCopy {
  status: string
  access: string
  renewal: string | null
}

const PAID_STATES: ReadonlySet<BillingState> = new Set(['active', 'canceling'])

export function normalizeBillingState(value: unknown): BillingState {
  if (value === 'trialing' || value === 'active' || value === 'past_due' || value === 'canceling' || value === 'canceled' || value === 'expired') {
    return value
  }
  return 'expired'
}

export function canUsePaidFeatures(snapshot: BillingSnapshot | null, now = Date.now()): boolean {
  if (!snapshot || !PAID_STATES.has(snapshot.state)) return false
  if (snapshot.currentPeriodEnd == null) return true
  return snapshot.currentPeriodEnd > now
}

export function billingCopy(snapshot: BillingSnapshot | null, locale: 'zh' | 'en', now = Date.now()): BillingCopy {
  if (!snapshot) {
    return locale === 'en'
      ? { status: 'Free', access: 'Trial access', renewal: null }
      : { status: '自由体验', access: '试用权益', renewal: null }
  }
  const active = canUsePaidFeatures(snapshot, now)
  const status = locale === 'en'
    ? ({ trialing: 'Trial', active: 'Active', canceling: 'Ends soon', past_due: 'Payment needed', canceled: 'Canceled', expired: 'Expired' }[snapshot.state])
    : ({ trialing: '试用中', active: '生效中', canceling: '即将结束', past_due: '需要处理扣款', canceled: '已取消', expired: '已到期' }[snapshot.state])
  const access = active
    ? (locale === 'en' ? 'Paid features available' : '付费功能可用')
    : (locale === 'en' ? 'Free features available' : '免费功能可用')
  const renewal = snapshot.currentPeriodEnd && active
    ? (locale === 'en' ? `Renews ${new Date(snapshot.currentPeriodEnd).toLocaleDateString('en-US')}` : `服务至 ${new Date(snapshot.currentPeriodEnd).toLocaleDateString('zh-CN')}`)
    : null
  return { status, access, renewal }
}
