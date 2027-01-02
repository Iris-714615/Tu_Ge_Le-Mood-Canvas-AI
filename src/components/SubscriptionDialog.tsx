import { useProductDialog } from './use-product-dialog'
import { Check, ChevronRight, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  PRODUCT_PLANS,
  TRIAL_CREDITS,
  createTrialEntitlement,
  consumeCredits,
  releaseCredits,
  formatPlanPrice,
  creditsForPeriod,
  planById,
  isTrialActive,
  type ProductEntitlement,
  type ProductPlanId,
} from '../account-entitlements'
import { productCopy, type ProductLocale } from '../product-locale'
import type { AccountUser } from './AccountDialog'
import { creditsGuidance } from '../billing/credits-guidance'
import { trialConversionMessage } from '../billing/trial-conversion'
import { clearPendingCheckout, createPendingCheckout, ensurePendingCheckoutRequestId, readPendingCheckout, savePendingCheckout, type PendingCheckout } from '../billing/pending-checkout'
import type { CheckoutOrderState } from '../billing/order-intent'

type SubscriptionDialogProps = {
  locale: ProductLocale
  open: boolean
  accountUser?: AccountUser | null
  onClose: () => void
  onRequestAccount?: () => void
  onEntitlementChange?: (entitlement: ProductEntitlement) => void
}

type BillingCadence = 'monthly' | 'annual'

type BillingHistoryEntry = {
  kind: 'order' | 'cycle'
  id: string
  planId: string
  cadence: BillingCadence
  amountCents?: number | null
  currency?: string | null
  state: 'created' | 'pending' | 'paid' | 'failed' | 'canceled' | 'refunded'
  credits?: number
  creditsGranted?: boolean
  occurredAt?: number
  updatedAt: number
}

type BillingHistoryAnomaly = {
  code: 'payment_failed' | 'past_due' | 'grant_pending' | 'checkout_stale'
  severity: 'warning' | 'error'
  sourceId: string
  occurredAt: number
}

type BillingHistoryResponse = {
  entries: BillingHistoryEntry[]
  anomalies: BillingHistoryAnomaly[]
  lastUpdatedAt: number | null
}

const STORAGE_PREFIX = 'tugele-entitlement-v2:'
const LEGACY_STORAGE_PREFIX = 'tugele-entitlement-v1:'

function readEntitlement(ownerId: string): ProductEntitlement | null {
  try {
    const current = JSON.parse(localStorage.getItem(STORAGE_PREFIX + ownerId) || 'null') as ProductEntitlement | null
    if (current?.version === 1 && current.ownerId === ownerId) return current
    const legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE_PREFIX + ownerId) || 'null') as ProductEntitlement | null
    if (legacy?.version !== 1 || legacy.ownerId !== ownerId) return null
    const migrated: ProductEntitlement = legacy.planId === 'free'
      ? { ...legacy, credits: Math.min(legacy.credits, TRIAL_CREDITS), grantedCredits: TRIAL_CREDITS, updatedAt: Date.now() }
      : { ...legacy, updatedAt: Date.now() }
    localStorage.setItem(STORAGE_PREFIX + ownerId, JSON.stringify(migrated))
    return migrated
  } catch {
    return null
  }
}

export function saveProductEntitlement(value: ProductEntitlement) {
  localStorage.setItem(STORAGE_PREFIX + value.ownerId, JSON.stringify(value))
}


export function readProductEntitlement(ownerId: string) {
  if (typeof window === 'undefined') return null
  return readEntitlement(ownerId)
}

export function releaseProductCredits(ownerId: string, units = 1) {
  if (typeof window === 'undefined') return null
  const current = readEntitlement(ownerId)
  if (!current) return null
  const next = releaseCredits(current, units)
  if (next) saveProductEntitlement(next)
  return next
}

export function consumeProductCredits(ownerId: string, units = 1) {
  if (typeof window === 'undefined') return null
  const current = readEntitlement(ownerId)
  if (current && current.planId === 'free' && !isTrialActive(current)) return null
  const source = current || createTrialEntitlement(ownerId)
  const next = consumeCredits(source, units)
  if (next) saveProductEntitlement(next)
  return next
}

export function SubscriptionDialog(props: SubscriptionDialogProps) {
  if (!props.open) return null
  return <OpenSubscriptionDialog key={props.accountUser?.id ?? 'guest'} {...props} />
}

function OpenSubscriptionDialog({ locale, open, accountUser, onClose, onRequestAccount, onEntitlementChange }: SubscriptionDialogProps) {
  const copy = productCopy[locale]
  const dialog = useProductDialog(open, '.membership-entry')
  const ownerId = accountUser?.id || 'guest'
  const [entitlement, setEntitlement] = useState<ProductEntitlement | null>(null)
  const [selectedPlan, setSelectedPlan] = useState<ProductPlanId>('deep')
  const visiblePlans = useMemo(() => PRODUCT_PLANS.filter(plan => ['free', 'gentle', 'deep'].includes(plan.id)), [])
  const [cadence, setCadence] = useState<BillingCadence>('monthly')
  const [notice, setNotice] = useState('')
  const [billingConfigured, setBillingConfigured] = useState(false)
  const [billingReadiness, setBillingReadiness] = useState<{ status: 'ready' | 'setup_required' | 'adapter_pending' | 'demo_locked' | 'storage_missing'; publicMessageCode?: string; checkoutCapable?: boolean; webhookCapable?: boolean } | null>(null)
  const [interestSaved, setInterestSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [checkoutState, setCheckoutState] = useState<'idle' | 'pending' | 'ready' | 'restored'>('idle')
  const [pendingCheckout, setPendingCheckout] = useState<PendingCheckout | null>(null)
  const [latestOrder, setLatestOrder] = useState<{ id: string; planId: string; cadence: BillingCadence; amountCents: number; state: CheckoutOrderState; providerReady: boolean; checkoutUrl?: string | null; checkoutSessionState?: 'created' | 'pending' | 'unavailable'; nextAction: string } | null>(null)
  const [billingSubscription, setBillingSubscription] = useState<{ status: string; currentPeriodEnd: number | null; cancelAtPeriodEnd: boolean } | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [checking, setChecking] = useState(true)
  const [billingHistory, setBillingHistory] = useState<BillingHistoryResponse | null>(null)
  const subscribed = billingSubscription && !['expired', 'canceled'].includes(billingSubscription.status)
  const canCheckout = billingReadiness?.status === 'ready'
  const activePlan = useMemo(() => planById(entitlement?.planId), [entitlement?.planId])
  const chosenPlan = useMemo(() => planById(selectedPlan), [selectedPlan])
  const conversion = trialConversionMessage(entitlement, locale)
  const trialEnded = entitlement?.planId === 'free' && entitlement.activeUntil != null && entitlement.activeUntil <= Date.now()
  const remaining = entitlement?.activeUntil != null && entitlement.activeUntil <= Date.now() ? 0 : entitlement?.credits ?? (accountUser ? 0 : TRIAL_CREDITS)
  function formatBillingDate(value: number | null | undefined) {
    if (!value) return locale === 'en' ? 'Date pending' : '日期待确认'
    return new Date(value).toLocaleDateString(locale === 'en' ? 'en-US' : 'zh-CN', { year: 'numeric', month: 'short', day: 'numeric' })
  }
  function formatBillingAmount(cents: number | null | undefined, currency = 'CNY') {
    if (cents == null) return locale === 'en' ? 'Amount pending' : '金额待确认'
    return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'zh-CN', { style: 'currency', currency, minimumFractionDigits: 2 }).format(cents / 100)
  }
  function billingStateLabel(state: BillingHistoryEntry['state']) {
    const labels = locale === 'en'
      ? { created: 'Checkout started', pending: 'Processing', paid: 'Paid', failed: 'Payment failed', canceled: 'Canceled', refunded: 'Refunded' }
      : { created: '已创建订单', pending: '处理中', paid: '已支付', failed: '支付失败', canceled: '已取消', refunded: '已退款' }
    return labels[state]
  }
  function billingAnomalyMessage(code: BillingHistoryAnomaly['code']) {
    const messages = locale === 'en'
      ? { payment_failed: 'Check the payment status before trying again.', past_due: 'Your subscription is past due. Membership access may stop after the current period.', grant_pending: 'Payment is confirmed and credits are still being reconciled.', checkout_stale: 'A checkout was left unfinished. Your plan choice is still available.' }
      : { payment_failed: '请先核对扣款结果，避免重复支付。', past_due: '订阅扣款逾期，当前周期结束后会员权益可能停止。', grant_pending: '支付已确认，额度正在对账发放。', checkout_stale: '有一笔结算还没有完成，你之前选择的方案仍然保留。' }
    return messages[code]
  }

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setChecking(true)
    if (refresh === 0) setNotice('')
    setInterestSaved(false)
    setCheckoutState('idle')
    const pending = readPendingCheckout()
    setPendingCheckout(pending)
    if (pending) {
      setSelectedPlan(pending.planId)
      setCadence(pending.cadence)
      setCheckoutState(accountUser ? 'restored' : 'idle')
    }
    setEntitlement(readEntitlement(ownerId))
    Promise.all([
      fetch('/api/account/entitlements', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal }).then(response => response.ok ? response.json() : null),
      fetch('/api/account/membership-interest', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal }).then(response => response.ok ? response.json() : null),
      fetch('/api/account/overview', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal }).then(response => response.ok ? response.json() : null),
      accountUser ? fetch('/api/account/billing-history?limit=12', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal }).then(response => response.ok ? response.json() : null) : Promise.resolve(null),
     ]).then(([entitlementBody, interestBody, overviewBody, billingHistoryBody]) => {
      if (controller.signal.aborted) return
      setBillingConfigured(Boolean(entitlementBody?.billingConfigured))
      setBillingReadiness(overviewBody?.billingReadiness ?? entitlementBody?.billingReadiness ?? null)
      setLatestOrder(overviewBody?.latestOrder ?? null)
      setBillingSubscription(overviewBody?.billingSubscription ?? null)
      setBillingHistory(billingHistoryBody?.history ?? null)
      if (entitlementBody?.entitlement?.ownerId === ownerId) {
        saveProductEntitlement(entitlementBody.entitlement as ProductEntitlement)
        setEntitlement(entitlementBody.entitlement as ProductEntitlement)
        onEntitlementChange?.(entitlementBody.entitlement as ProductEntitlement)
      }
      if (!pending && interestBody?.interest?.plan_id && ['gentle', 'deep'].includes(interestBody.interest.plan_id)) {
        setSelectedPlan(interestBody.interest.plan_id as ProductPlanId)
        setCadence(interestBody.interest.cadence === 'annual' ? 'annual' : 'monthly')
        setInterestSaved(true)
      }
    }).catch(() => {
      if (controller.signal.aborted) return
      setBillingConfigured(false)
      setBillingReadiness(null)
      setBillingHistory(null)
    }).finally(() => { if (!controller.signal.aborted) setChecking(false) })
    return () => controller.abort()
  }, [open, ownerId, accountUser, refresh, onEntitlementChange])

  function commit(next: ProductEntitlement) {
    saveProductEntitlement(next)
    setEntitlement(next)
    onEntitlementChange?.(next)
  }

  async function startTrial() {
    if (entitlement) {
      if (remaining > 0) return onClose()
      setNotice(locale === 'en' ? 'No trial readings remaining.' : '当前没有可用的体验次数。')
      return
    }
    setBusy(true)
    try {
      if (accountUser) {
        const response = await fetch('/api/account/entitlements/trial', { method: 'POST', credentials: 'same-origin' })
        const body = await response.json().catch(() => ({})) as { entitlement?: ProductEntitlement }
        if (response.ok && body.entitlement) {
          commit(body.entitlement)
          setNotice(copy.trialStarted.replace('{credits}', String(body.entitlement.credits)))
          return
        }
        setNotice(copy.accountUnavailable)
        return
      }
      const next = createTrialEntitlement(ownerId)
      commit(next)
      setNotice(copy.trialStarted.replace('{credits}', String(TRIAL_CREDITS)))
    } catch {
      setNotice(copy.accountUnavailable)
    } finally {
      setBusy(false)
    }
  }

  function selectPlan(planId: ProductPlanId) {
    setSelectedPlan(planId)
    setInterestSaved(false)
    setNotice('')
    if (planId === 'free') {
      clearPendingCheckout()
      setPendingCheckout(null)
      return
    }
    if (pendingCheckout) {
      const next = createPendingCheckout(planId, cadence)
      if (next) {
        savePendingCheckout(next)
        setPendingCheckout(next)
      }
    }
  }

  async function startCheckout() {
    if (selectedPlan === 'free') {
      await startTrial()
      return
    }
    if (!accountUser) {
      const pending = createPendingCheckout(selectedPlan, cadence)
      if (pending) {
        savePendingCheckout(pending)
        setPendingCheckout(pending)
      }
      setNotice(copy.interestRequiresAccount)
      onRequestAccount?.()
      return
    }
    setBusy(true)
    setCheckoutState('idle')
    try {
      const saved = readPendingCheckout()
      const pending = saved?.planId === selectedPlan && saved.cadence === cadence ? saved : createPendingCheckout(selectedPlan, cadence)
      const stablePending = pending ? ensurePendingCheckoutRequestId(pending) : null
      if (stablePending) {
        savePendingCheckout({ ...stablePending, state: 'ready_to_resume' })
        setPendingCheckout({ ...stablePending, state: 'ready_to_resume' })
      }
      const requestId = stablePending?.requestId ?? crypto.randomUUID()
      const response = await fetch('/api/billing/checkout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestId },
        body: JSON.stringify({ planId: selectedPlan, cadence, idempotencyKey: requestId }),
      })
      const body = await response.json().catch(() => ({})) as { checkout?: { id: string; amountCents?: number; currency?: string; state?: CheckoutOrderState; providerReady?: boolean; checkoutUrl?: string | null; checkoutSessionState?: 'created' | 'pending' | 'unavailable'; nextAction?: string; planId?: string; cadence?: BillingCadence }; error?: string; replayed?: boolean }
      if (response.ok && body.checkout) {
        setLatestOrder({ id: body.checkout.id, planId: body.checkout.planId ?? selectedPlan, cadence: body.checkout.cadence ?? cadence, amountCents: body.checkout.amountCents ?? 0, state: body.checkout.state ?? 'created', providerReady: Boolean(body.checkout.providerReady), checkoutUrl: body.checkout.checkoutUrl ?? null, checkoutSessionState: body.checkout.checkoutSessionState, nextAction: body.checkout.nextAction ?? 'connect_payment' })
        if (body.checkout.providerReady && body.checkout.checkoutUrl) {
          clearPendingCheckout()
          setPendingCheckout(null)
          setCheckoutState('ready')
          setNotice(copy.checkoutOpen)
          window.location.assign(body.checkout.checkoutUrl)
          return
        }
        setCheckoutState('pending')
        setNotice(copy.checkoutProviderUnavailable)
        return
      }
      if (body.error === 'billing_not_configured' || body.error === 'checkout_storage_unavailable') {
        setNotice(copy.checkoutNotReady)
        return
      }
      if (response.status === 409) {
        if (body.error === 'checkout_in_progress') {
          setNotice(locale === 'en' ? 'Another checkout is open. Check your previous plan and payment status before switching.' : '还有一笔结账未完成。请先核对之前的套餐和支付状态，再切换方案。')
          return
        }
        if (body.error === 'checkout_review_required' || body.error === 'checkout_provider_changed') {
          setNotice(locale === 'en' ? 'Please contact support to check your previous order before paying again.' : '上笔订单状态需要核对，请联系支持，暂时不要重复付款。')
          return
        }
        clearPendingCheckout()
        setPendingCheckout(null)
        setLatestOrder(null)
        setNotice(body.error === 'subscription_already_exists'
          ? (locale === 'en' ? 'Your subscription or payment is already on file. Check your billing history.' : '已找到订阅或付款记录，请查看账单。')
          : (locale === 'en' ? 'This checkout has closed. Check your bill before starting again.' : '本次结账已关闭，请核对账单后重新选择。'))
        setRefresh(value => value + 1)
        return
      }
      if (response.status === 503 && body.checkout) {
        setLatestOrder({ id: body.checkout.id, planId: body.checkout.planId ?? selectedPlan, cadence: body.checkout.cadence ?? cadence, amountCents: body.checkout.amountCents ?? 0, state: body.checkout.state ?? 'created', providerReady: false, checkoutUrl: null, checkoutSessionState: body.checkout.checkoutSessionState ?? 'unavailable', nextAction: body.checkout.nextAction ?? 'connect_payment' })
        setCheckoutState('pending')
        setNotice(body.error === 'provider_unavailable' ? copy.checkoutProviderUnavailable : copy.checkoutNotReady)
        return
      }
      setNotice(copy.accountUnavailable)
    } catch {
      setNotice(copy.accountUnavailable)
    } finally {
      setBusy(false)
    }
  }

  async function updateSubscription(action: 'cancel' | 'resume') {
    if (!accountUser || !billingSubscription) return
    setBusy(true)
    try {
      const response = await fetch(`/api/account/subscription/${action}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      const body = await response.json().catch(() => ({})) as { subscription?: { status: string; currentPeriodEnd: number | null; cancelAtPeriodEnd: boolean }; error?: string }
      if (!response.ok || !body.subscription) {
        setNotice(locale === 'en' ? 'Subscription management is temporarily unavailable.' : '订阅管理暂时不可用，请稍后再试。')
        return
      }
      setBillingSubscription(body.subscription)
      setNotice(action === 'cancel'
        ? (locale === 'en' ? 'Your membership will remain active until the current period ends.' : '当前周期结束前会员权益仍然有效。')
        : (locale === 'en' ? 'Your renewal has been restored.' : '续订已恢复。'))
    } catch {
      setNotice(locale === 'en' ? 'Subscription management is temporarily unavailable.' : '订阅管理暂时不可用，请稍后再试。')
    } finally {
      setBusy(false)
    }
  }

  async function saveInterest() {
    if (selectedPlan === 'free') {
      await startTrial()
      return
    }
    if (!accountUser) {
      const pending = createPendingCheckout(selectedPlan, cadence)
      if (pending) {
        savePendingCheckout(pending)
        setPendingCheckout(pending)
      }
      setNotice(copy.interestRequiresAccount)
      onRequestAccount?.()
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/account/membership-interest', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: selectedPlan, cadence }),
      })
      if (!response.ok) {
        setNotice(copy.accountUnavailable)
        return
      }
      setInterestSaved(true)
      setNotice(copy.interestSaved)
    } catch {
      setNotice(copy.accountUnavailable)
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null
  return (
    <dialog className="subscription-dialog" ref={dialog} onCancel={event => { event.preventDefault(); onClose() }} aria-label={copy.membershipTitle}>
      <div className="subscription-card">
        <button type="button" className="subscription-close" onClick={onClose} aria-label={copy.close}><X aria-hidden="true" /></button>
        <div className="subscription-hero">
          <div className="subscription-kicker"><Sparkles aria-hidden="true" /> {copy.membershipKicker}</div>
          <h2>{copy.membershipTitle}</h2>
          <p>{subscribed ? (locale === 'en' ? 'Review your balance, payments and renewal here.' : '在这里查看剩余次数、核对到账记录或管理续订。') : copy.membershipSubtitle}</p>
        </div>

        <div className="subscription-status-grid">
          <div className="subscription-balance-card">
            <span>{copy.creditBalance}</span>
            <strong className="tabular-nums">{remaining}</strong>
            <small>{trialEnded ? (locale === 'en' ? 'Your 7-day trial ended. Your local drawings are still available.' : '7 天体验已结束，本机画册仍可使用。') : creditsGuidance(remaining, locale, Boolean(accountUser))}</small>
          </div>
          <div className="subscription-current-card">
            <span>{copy.currentPlan}</span>
            <strong>{locale === 'en' ? activePlan.nameEn : activePlan.name}</strong>
            <small title={accountUser?.email}>{accountUser ? accountUser.email : copy.guestMode}</small>
          </div>
        </div>

        {billingSubscription && <aside className={`subscription-cycle-card subscription-cycle-${billingSubscription.status}`} role="status">
          <div><span>{locale === 'en' ? 'Subscription status' : '订阅状态'}</span><strong>{locale === 'en' ? ({ active: 'Active', canceling: 'Ends at period end', past_due: 'Payment needs attention', canceled: 'Canceled', expired: 'Expired', trialing: 'Trial' } as Record<string, string>)[billingSubscription.status] ?? billingSubscription.status : ({ active: '生效中', canceling: '周期结束后停止', past_due: '扣款需要处理', canceled: '已取消', expired: '已到期', trialing: '试用中' } as Record<string, string>)[billingSubscription.status] ?? billingSubscription.status}</strong></div>
          <small>{billingSubscription.currentPeriodEnd ? (locale === 'en' ? `Current period ends ${new Date(billingSubscription.currentPeriodEnd).toLocaleDateString('en-US')}` : `当前周期至 ${new Date(billingSubscription.currentPeriodEnd).toLocaleDateString('zh-CN')}`) : (locale === 'en' ? 'Cycle information will appear after payment confirmation.' : '支付确认后会显示账期信息。')}</small>
          {billingSubscription.status !== 'canceled' && billingSubscription.status !== 'expired' && <button type="button" className="subscription-cycle-action" onClick={() => void updateSubscription(billingSubscription.cancelAtPeriodEnd ? 'resume' : 'cancel')} disabled={busy}>{billingSubscription.cancelAtPeriodEnd ? (locale === 'en' ? 'Keep renewing' : '恢复续订') : (locale === 'en' ? 'Cancel at period end' : '周期结束后取消')}</button>}
        </aside>}

        {accountUser && !checking && !billingHistory && billingConfigured && <p role="status" className="subscription-history-empty">{locale === 'en' ? 'Billing history unavailable. ' : '暂时无法读取账单。'}<button type="button" onClick={() => setRefresh(value => value + 1)}>{locale === 'en' ? 'Retry' : '重试'}</button></p>}
        {accountUser && billingHistory && <section className="subscription-billing-history" aria-label={copy.billingHistoryTitle}>
          <div className="subscription-history-heading"><div><span>{copy.billingHistoryKicker}</span><h3>{copy.billingHistoryTitle}</h3></div><small>{billingHistory.lastUpdatedAt ? `${copy.billingHistoryUpdated} ${formatBillingDate(billingHistory.lastUpdatedAt)}` : copy.billingHistoryEmpty}</small></div>
          {billingHistory.anomalies.length > 0 && <div className="subscription-history-alerts" role="status">
            {billingHistory.anomalies.slice(0, 2).map(anomaly => <div className={`subscription-history-alert subscription-history-alert-${anomaly.severity}`} key={`${anomaly.code}-${anomaly.sourceId}`}><span className="subscription-history-alert-dot" aria-hidden="true" /><span>{billingAnomalyMessage(anomaly.code)}</span></div>)}
          </div>}
          {billingHistory.entries.length > 0 ? <div className="subscription-history-list">
            {billingHistory.entries.slice(0, 6).map(entry => <div className="subscription-history-row" key={`${entry.kind}-${entry.id}`}>
              <div className="subscription-history-row-main"><strong>{entry.kind === 'cycle' ? copy.billingHistoryCycle : copy.billingHistoryOrder}</strong><small>{locale === 'en' ? planById(entry.planId).nameEn : planById(entry.planId).name} · {entry.cadence === 'annual' ? copy.annual : copy.monthly}{entry.kind === 'cycle' && entry.state === 'paid' && entry.amountCents != null && ` · ${formatBillingAmount(entry.amountCents, entry.currency ?? 'CNY')}`}</small></div>
              <div className="subscription-history-row-meta"><strong>{entry.kind === 'cycle' && entry.state === 'paid' ? (entry.creditsGranted ? (locale === 'en' ? `+${entry.credits} readings` : `+${entry.credits} 次`) : (locale === 'en' ? 'Credits pending' : '额度待到账')) : formatBillingAmount(entry.amountCents, entry.currency ?? 'CNY')}</strong><span className={`subscription-history-state subscription-history-state-${entry.state}`}>{billingStateLabel(entry.state)}</span><small>{formatBillingDate(entry.kind === 'cycle' ? entry.occurredAt : entry.updatedAt)}</small></div>
            </div>)}
          </div> : <p className="subscription-history-empty">{copy.billingHistoryEmpty}</p>}
          <div className="subscription-history-actions">
            <button type="button" className="subscription-history-retry" disabled={checking} onClick={() => setRefresh(value => value + 1)}>{checking ? (locale === 'en' ? 'Checking…' : '核对中…') : (locale === 'en' ? 'Refresh billing' : '刷新账单')}</button>
            <a className="subscription-history-export" href={`/api/account/billing-history/export?locale=${locale}`} download>{copy.billingExport}</a>
            <small>{copy.billingExportHint}</small>
          </div>
        </section>}
        {!entitlement && (
          <div className="subscription-trial-banner">
            <div><strong>{copy.trialBannerTitle}</strong><span>{copy.trialBannerText.replace('{credits}', String(TRIAL_CREDITS))}</span></div>
            <button type="button" className="subscription-trial-button" onClick={() => void startTrial()} disabled={busy}>{copy.startTrial}<ChevronRight aria-hidden="true" /></button>
          </div>
        )}

        {notice && <p className="subscription-notice" role="status">{notice}</p>}
        {latestOrder && !(subscribed && latestOrder.state === 'paid' && billingHistory?.entries.length) && <aside className={`subscription-order-status subscription-order-${latestOrder.state}`} role="status">
          <div className="subscription-order-status-icon" aria-hidden="true">{latestOrder.state === 'paid' ? '✓' : latestOrder.state === 'failed' ? '!' : latestOrder.state === 'canceled' ? '×' : '•'}</div>
          <div><strong>{locale === 'en' ? 'Order ' : '订单 '}{latestOrder.id.slice(-8)}</strong><span>{latestOrder.state === 'created' ? (locale === 'en' ? 'Saved. Payment channel is being connected.' : '已保存，支付通道正在接入。') : latestOrder.state === 'pending' ? (locale === 'en' ? 'Waiting for payment confirmation.' : '等待支付确认。') : latestOrder.state === 'paid' ? (locale === 'en' ? 'Payment confirmed. Check the credit balance above.' : '已确认收款，到账情况请查看上方额度。') : latestOrder.state === 'failed' ? (locale === 'en' ? 'Payment failed. You can retry.' : '支付失败，可以重试。') : latestOrder.state === 'canceled' ? (locale === 'en' ? 'Canceled. You can start again.' : '已取消，可以重新发起。') : (locale === 'en' ? 'Refunded. Contact support if needed.' : '已退款，如需帮助请联系客服。')}</span></div>
          <span className="subscription-order-state">{billingStateLabel(latestOrder.state)}</span>
        </aside>}
        {pendingCheckout && !subscribed && <aside className="subscription-recovery-banner" role="status"><span className="subscription-recovery-dot" aria-hidden="true" /><div><strong>{copy.checkoutRestoreTitle}</strong><small>{accountUser ? copy.checkoutAccountReady : copy.checkoutRestoreText}</small></div><span className="subscription-recovery-state">{copy.checkoutIntentStatus}</span></aside>}
        {conversion && !subscribed && !pendingCheckout && <aside className="subscription-conversion-hint" role="note"><strong>{conversion.title}</strong><span>{conversion.body}</span></aside>}

        <div className="subscription-section-heading">
          <div><span>{copy.planEyebrow}</span><h3>{copy.choosePlan}</h3></div>
          <fieldset className="subscription-cadence">
            <legend className="sr-only">{locale === 'en' ? 'Billing cadence' : '计费周期'}</legend>
            <button type="button" aria-pressed={cadence === 'monthly'} className={cadence === 'monthly' ? 'is-active' : ''} onClick={() => { setCadence('monthly'); setInterestSaved(false); if (pendingCheckout) { const next = createPendingCheckout(selectedPlan, 'monthly'); if (next) { savePendingCheckout(next); setPendingCheckout(next) } } }}>{copy.monthly}</button>
            <button type="button" aria-pressed={cadence === 'annual'} className={cadence === 'annual' ? 'is-active' : ''} onClick={() => { setCadence('annual'); setInterestSaved(false); if (pendingCheckout) { const next = createPendingCheckout(selectedPlan, 'annual'); if (next) { savePendingCheckout(next); setPendingCheckout(next) } } }}>{copy.annual}<em>{copy.annualSave}</em></button>
          </fieldset>
        </div>
        <div className="subscription-plan-grid">
          {visiblePlans.map(plan => {
            const selected = selectedPlan === plan.id
            const isFree = plan.id === 'free'
            const annual = !isFree && cadence === 'annual'
            const features = (locale === 'en' ? plan.featuresEn : plan.features).slice(0, 3)
            if (annual) features[0] = locale === 'en' ? 'All annual credits issued upfront' : '全年额度一次到账'
            const planName = locale === 'en' ? plan.nameEn : plan.name
            return (
              <button type="button" key={plan.id} className={`subscription-plan ${selected ? 'is-selected' : ''} ${plan.recommended ? 'is-recommended' : ''} ${isFree ? 'is-free' : ''}`} onClick={() => selectPlan(plan.id)} aria-pressed={selected}>
                <span className="subscription-plan-main"><span className="subscription-plan-index">0{visiblePlans.indexOf(plan) + 1}</span><span><strong>{planName}</strong><small>{isFree ? (locale === 'en' ? 'A complete first reading, no account required.' : '先完整体验一次读画，不必注册。') : plan.id === 'gentle' ? (locale === 'en' ? 'A steady rhythm for a personal sketchbook.' : '给个人画册的稳定使用节奏。') : (locale === 'en' ? 'More continuity, more follow-up, more room to explore.' : '更完整的连续理解，留出更多追问空间。')}</small></span></span>
                <span className="subscription-plan-price"><strong>{formatPlanPrice(plan, locale, cadence)}</strong>{cadence === 'annual' && !isFree && <small>{locale === 'en' ? 'Save two months' : '省 2 个月'}</small>}</span>
                <span className="subscription-plan-credits"><strong className="tabular-nums">{creditsForPeriod(plan, cadence)}</strong><small>{isFree ? (locale === 'en' ? 'uses / 7-day trial' : '次 / 7 天体验') : annual ? (locale === 'en' ? 'readings / year' : '次 / 年') : copy.creditsPerMonth}</small></span>
                <span className="subscription-plan-features">{features.map(feature => <span key={feature}><Check aria-hidden="true" />{feature}</span>)}</span>
                <span className="subscription-plan-action">{selected ? (isFree ? (locale === 'en' ? 'Selected' : '已选') : copy.planSelected) : (isFree ? (locale === 'en' ? 'Start free' : '免费开始') : copy.selectPlan)}<ChevronRight aria-hidden="true" /></span>
              </button>
            )
          })}
        </div>

        <p className="reading-cost">{locale === 'en' ? 'One credit includes the first look and your first message in the same conversation. Each further message costs one credit. Rewrites are included.' : '同一对话中，初读画面和第一条补充合计 1 次。之后每条新消息用 1 次，重写原回信不另扣。'}</p>
        {!subscribed && billingReadiness && billingReadiness.status !== 'ready' && <aside className={`subscription-billing-readiness subscription-billing-${billingReadiness.status}`} role="status">
          <span className="subscription-billing-readiness-dot" aria-hidden="true" />
          <div><strong>{locale === 'en' ? (billingReadiness.status === 'adapter_pending' ? 'Secure checkout is being connected' : billingReadiness.status === 'demo_locked' ? 'Demo mode is active' : 'Membership checkout is preparing') : (billingReadiness.status === 'adapter_pending' ? '安全支付正在接入' : billingReadiness.status === 'demo_locked' ? '当前为演示模式' : '会员支付正在准备')}</strong><small>{locale === 'en' ? (billingReadiness.status === 'adapter_pending' ? 'You can save your choice now. No payment will be taken.' : 'You can still start the free reading. Paid membership will become available after the payment setup is complete.') : (billingReadiness.status === 'adapter_pending' ? '可先保存套餐偏好，此时不会扣款。' : '你仍然可以先开始免费读画，支付配置完成后再开通会员。')}</small></div>
          <span className="subscription-billing-readiness-state">{locale === 'en' ? billingReadiness.status.replace('_', ' ') : billingReadiness.status === 'adapter_pending' ? '待接入' : billingReadiness.status === 'demo_locked' ? '演示模式' : '待配置'}</span>
        </aside>}

        <div className="subscription-commit-bar">
          <div><span>{locale === 'en' ? 'Your choice' : '你的选择'}</span><strong>{locale === 'en' ? chosenPlan.nameEn : chosenPlan.name} · {formatPlanPrice(chosenPlan, locale, cadence)}</strong><small>{selectedPlan === 'free' ? (locale === 'en' ? 'No account or payment required to start.' : '开始体验无需注册，也不会扣款。') : cadence === 'annual' ? (locale === 'en' ? 'Annual credits issued upfront. Renews yearly. Cancel anytime.' : '全年额度一次到账，按年自动续费，可随时取消。') : copy.planPriceHint}</small></div>
          <div className="subscription-commit-actions">
            {selectedPlan !== 'free' && !subscribed && <button type="button" className={`subscription-interest-button ${canCheckout ? 'subscription-interest-secondary' : ''}`} onClick={() => void saveInterest()} disabled={busy || checking || interestSaved}>
              {interestSaved ? (locale === 'en' ? 'Choice saved' : '已保存偏好') : accountUser ? copy.interestCta : copy.savePlanState}
            </button>}
            {(selectedPlan === 'free' || canCheckout || subscribed) && <button type="button" className="subscription-interest-button" onClick={() => void startCheckout()} disabled={busy || checking || Boolean(subscribed && selectedPlan !== 'free')}>
              {selectedPlan === 'free' ? (entitlement && remaining > 0 ? (locale === 'en' ? 'Back to drawing' : '返回画画') : copy.startTrial)
                : subscribed ? (locale === 'en' ? 'Already subscribed' : '已有订阅')
                : checkoutState === 'pending' ? copy.checkoutPending : checkoutState === 'ready' ? copy.checkoutReady : copy.checkoutCta}
              <ChevronRight aria-hidden="true" />
            </button>}
          </div>
        </div>
        {selectedPlan !== 'free' && !subscribed && <p className="subscription-privacy-note">{copy.interestPrivacy}</p>}

        <div className="subscription-footnote">
          <span>{canCheckout || subscribed ? copy.cancelAnytime : copy.billingFootnote}</span>
        </div>
      </div>
    </dialog>
  )
}
