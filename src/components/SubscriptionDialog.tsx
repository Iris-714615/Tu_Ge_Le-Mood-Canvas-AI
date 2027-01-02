import { Check, ChevronRight, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  PRODUCT_PLANS,
  TRIAL_CREDITS,
  createTrialEntitlement,
  consumeCredits,
  releaseCredits,
  formatPlanPrice,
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

export function SubscriptionDialog({ locale, open, accountUser, onClose, onRequestAccount, onEntitlementChange }: SubscriptionDialogProps) {
  const copy = productCopy[locale]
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
  const activePlan = useMemo(() => planById(entitlement?.planId), [entitlement?.planId])
  const chosenPlan = useMemo(() => planById(selectedPlan), [selectedPlan])
  const conversion = trialConversionMessage(entitlement, locale)

  useEffect(() => {
    if (!open) return
    setNotice('')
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
      fetch('/api/account/entitlements', { credentials: 'same-origin', cache: 'no-store' }).then(response => response.ok ? response.json() : null),
      fetch('/api/account/membership-interest', { credentials: 'same-origin', cache: 'no-store' }).then(response => response.ok ? response.json() : null),
      fetch('/api/account/overview', { credentials: 'same-origin', cache: 'no-store' }).then(response => response.ok ? response.json() : null),
    ]).then(([entitlementBody, interestBody, overviewBody]) => {
      setBillingConfigured(Boolean(entitlementBody?.billingConfigured))
      setBillingReadiness(overviewBody?.billingReadiness ?? entitlementBody?.billingReadiness ?? null)
      setLatestOrder(overviewBody?.latestOrder ?? null)
      setBillingSubscription(overviewBody?.billingSubscription ?? null)
      if (entitlementBody?.entitlement) {
        saveProductEntitlement(entitlementBody.entitlement as ProductEntitlement)
        setEntitlement(entitlementBody.entitlement as ProductEntitlement)
      }
      if (!pending && interestBody?.interest?.plan_id && ['gentle', 'deep'].includes(interestBody.interest.plan_id)) {
        setSelectedPlan(interestBody.interest.plan_id as ProductPlanId)
        setCadence(interestBody.interest.cadence === 'annual' ? 'annual' : 'monthly')
        setInterestSaved(true)
      }
    }).catch(() => { setBillingConfigured(false); setBillingReadiness(null) })
  }, [open, ownerId, accountUser])

  function commit(next: ProductEntitlement) {
    saveProductEntitlement(next)
    setEntitlement(next)
    onEntitlementChange?.(next)
  }

  async function startTrial() {
    if (entitlement) {
      setNotice(copy.trialAlreadyStarted)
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
      }
      const next = createTrialEntitlement(ownerId)
      commit(next)
      setNotice(copy.trialStarted.replace('{credits}', String(TRIAL_CREDITS)))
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
      const pending = readPendingCheckout() ?? createPendingCheckout(selectedPlan, cadence)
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
    <dialog className="subscription-dialog" open aria-label={copy.membershipTitle}>
      <div className="subscription-card">
        <button type="button" className="subscription-close" onClick={onClose} aria-label={copy.close}><X aria-hidden="true" /></button>
        <div className="subscription-hero">
          <div className="subscription-kicker"><Sparkles aria-hidden="true" /> {copy.membershipKicker}</div>
          <h2>{copy.membershipTitle}</h2>
          <p>{copy.membershipSubtitle}</p>
        </div>

        <div className="subscription-status-grid">
          <div className="subscription-balance-card">
            <span>{copy.creditBalance}</span>
            <strong className="tabular-nums">{entitlement?.credits ?? 0}</strong>
            <small>{creditsGuidance(entitlement?.credits ?? 0, locale, Boolean(accountUser))}</small>
          </div>
          <div className="subscription-current-card">
            <span>{copy.currentPlan}</span>
            <strong>{locale === 'en' ? activePlan.nameEn : activePlan.name}</strong>
            <small>{accountUser ? accountUser.email : copy.guestMode}</small>
          </div>
        </div>

        {billingSubscription && <aside className={`subscription-cycle-card subscription-cycle-${billingSubscription.status}`} role="status">
          <div><span>{locale === 'en' ? 'Subscription status' : '订阅状态'}</span><strong>{locale === 'en' ? ({ active: 'Active', canceling: 'Ends at period end', past_due: 'Payment needs attention', canceled: 'Canceled', expired: 'Expired', trialing: 'Trial' } as Record<string, string>)[billingSubscription.status] ?? billingSubscription.status : ({ active: '生效中', canceling: '周期结束后停止', past_due: '扣款需要处理', canceled: '已取消', expired: '已到期', trialing: '试用中' } as Record<string, string>)[billingSubscription.status] ?? billingSubscription.status}</strong></div>
          <small>{billingSubscription.currentPeriodEnd ? (locale === 'en' ? `Current period ends ${new Date(billingSubscription.currentPeriodEnd).toLocaleDateString('en-US')}` : `当前周期至 ${new Date(billingSubscription.currentPeriodEnd).toLocaleDateString('zh-CN')}`) : (locale === 'en' ? 'Cycle information will appear after payment confirmation.' : '支付确认后会显示账期信息。')}</small>
          {billingSubscription.status !== 'canceled' && billingSubscription.status !== 'expired' && <button type="button" className="subscription-cycle-action" onClick={() => void updateSubscription(billingSubscription.cancelAtPeriodEnd ? 'resume' : 'cancel')} disabled={busy}>{billingSubscription.cancelAtPeriodEnd ? (locale === 'en' ? 'Keep renewing' : '恢复续订') : (locale === 'en' ? 'Cancel at period end' : '周期结束后取消')}</button>}
        </aside>}

        {!entitlement && (
          <div className="subscription-trial-banner">
            <div><strong>{copy.trialBannerTitle}</strong><span>{copy.trialBannerText.replace('{credits}', String(TRIAL_CREDITS))}</span></div>
            <button type="button" className="subscription-trial-button" onClick={() => void startTrial()} disabled={busy}>{copy.startTrial}<ChevronRight aria-hidden="true" /></button>
          </div>
        )}

        {notice && <p className="subscription-notice" role="status">{notice}</p>}
        {billingReadiness && billingReadiness.status !== 'ready' && <aside className={`subscription-billing-readiness subscription-billing-${billingReadiness.status}`} role="status">
          <span className="subscription-billing-readiness-dot" aria-hidden="true" />
          <div><strong>{locale === 'en' ? (billingReadiness.status === 'adapter_pending' ? 'Secure checkout is being connected' : billingReadiness.status === 'demo_locked' ? 'Demo mode is active' : 'Membership checkout is preparing') : (billingReadiness.status === 'adapter_pending' ? '安全支付正在接入' : billingReadiness.status === 'demo_locked' ? '当前为演示模式' : '会员支付正在准备')}</strong><small>{locale === 'en' ? (billingReadiness.status === 'adapter_pending' ? 'Your plan choice is saved. We will never mark an order paid before the payment provider confirms it.' : 'You can still start the free reading. Paid membership will become available after the payment setup is complete.') : (billingReadiness.status === 'adapter_pending' ? '你的套餐选择已保存。只有支付通道确认后才会标记为已付款。' : '你仍然可以先开始免费读画，支付配置完成后再开通会员。')}</small></div>
          <span className="subscription-billing-readiness-state">{locale === 'en' ? billingReadiness.status.replace('_', ' ') : billingReadiness.status === 'adapter_pending' ? '待接入' : billingReadiness.status === 'demo_locked' ? '演示模式' : '待配置'}</span>
        </aside>}

        {latestOrder && <aside className={`subscription-order-status subscription-order-${latestOrder.state}`} role="status">
          <div className="subscription-order-status-icon" aria-hidden="true">{latestOrder.state === 'paid' ? '✓' : latestOrder.state === 'failed' ? '!' : latestOrder.state === 'canceled' ? '×' : '•'}</div>
          <div><strong>{locale === 'en' ? 'Order ' : '订单 '}{latestOrder.id.slice(-8)}</strong><span>{latestOrder.state === 'created' ? (locale === 'en' ? 'Saved. Payment channel is being connected.' : '已保存，支付通道正在接入。') : latestOrder.state === 'pending' ? (locale === 'en' ? 'Waiting for payment confirmation.' : '等待支付确认。') : latestOrder.state === 'paid' ? (locale === 'en' ? 'Paid. Membership credits can be granted.' : '已支付，可发放会员额度。') : latestOrder.state === 'failed' ? (locale === 'en' ? 'Payment failed. You can retry.' : '支付失败，可以重试。') : latestOrder.state === 'canceled' ? (locale === 'en' ? 'Canceled. You can start again.' : '已取消，可以重新发起。') : (locale === 'en' ? 'Refunded. Contact support if needed.' : '已退款，如需帮助请联系客服。')}</span></div>
          <span className="subscription-order-state">{latestOrder.state.toUpperCase()}</span>
        </aside>}
        {pendingCheckout && <aside className="subscription-recovery-banner" role="status"><span className="subscription-recovery-dot" aria-hidden="true" /><div><strong>{copy.checkoutRestoreTitle}</strong><small>{accountUser ? copy.checkoutAccountReady : copy.checkoutRestoreText}</small></div><span className="subscription-recovery-state">{copy.checkoutIntentStatus}</span></aside>}
        {conversion && <aside className="subscription-conversion-hint" role="note"><strong>{conversion.title}</strong><span>{conversion.body}</span></aside>}

        <div className="subscription-section-heading">
          <div><span>{copy.planEyebrow}</span><h3>{copy.choosePlan}</h3></div>
          <fieldset className="subscription-cadence">
            <legend className="sr-only">{locale === 'en' ? 'Billing cadence' : '计费周期'}</legend>
            <button type="button" className={cadence === 'monthly' ? 'is-active' : ''} onClick={() => { setCadence('monthly'); setInterestSaved(false); if (pendingCheckout) { const next = createPendingCheckout(selectedPlan, 'monthly'); if (next) { savePendingCheckout(next); setPendingCheckout(next) } } }}>{copy.monthly}</button>
            <button type="button" className={cadence === 'annual' ? 'is-active' : ''} onClick={() => { setCadence('annual'); setInterestSaved(false); if (pendingCheckout) { const next = createPendingCheckout(selectedPlan, 'annual'); if (next) { savePendingCheckout(next); setPendingCheckout(next) } } }}>{copy.annual}<em>{copy.annualSave}</em></button>
          </fieldset>
        </div>
        <div className="subscription-plan-grid">
          {visiblePlans.map(plan => {
            const selected = selectedPlan === plan.id
            const isFree = plan.id === 'free'
            const planName = locale === 'en' ? plan.nameEn : plan.name
            return (
              <button type="button" key={plan.id} className={`subscription-plan ${selected ? 'is-selected' : ''} ${plan.recommended ? 'is-recommended' : ''} ${isFree ? 'is-free' : ''}`} onClick={() => selectPlan(plan.id)} aria-pressed={selected}>
                <span className="subscription-plan-main"><span className="subscription-plan-index">0{visiblePlans.indexOf(plan) + 1}</span><span><strong>{planName}</strong><small>{isFree ? (locale === 'en' ? 'A complete first reading, no account required.' : '先完整体验一次读画，不必注册。') : plan.id === 'gentle' ? (locale === 'en' ? 'A steady rhythm for a personal sketchbook.' : '给个人画册的稳定使用节奏。') : (locale === 'en' ? 'More continuity, more follow-up, more room to explore.' : '更完整的连续理解，留出更多追问空间。')}</small></span></span>
                <span className="subscription-plan-price"><strong>{formatPlanPrice(plan, locale, cadence)}</strong>{cadence === 'annual' && !isFree && <small>{locale === 'en' ? 'billed yearly' : '按年计费'}</small>}</span>
                <span className="subscription-plan-credits"><strong className="tabular-nums">{plan.monthlyCredits}</strong><small>{copy.creditsPerMonth}</small></span>
                <span className="subscription-plan-features">{(locale === 'en' ? plan.featuresEn : plan.features).slice(0, 3).map(feature => <span key={feature}><Check aria-hidden="true" />{feature}</span>)}</span>
                <span className="subscription-plan-action">{selected ? (isFree ? (locale === 'en' ? 'Selected' : '已选') : copy.planSelected) : (isFree ? (locale === 'en' ? 'Start free' : '免费开始') : copy.selectPlan)}<ChevronRight aria-hidden="true" /></span>
              </button>
            )
          })}
        </div>

        <div className="subscription-commit-bar">
          <div><span>{locale === 'en' ? 'Your choice' : '你的选择'}</span><strong>{locale === 'en' ? chosenPlan.nameEn : chosenPlan.name} · {formatPlanPrice(chosenPlan, locale, cadence)}</strong><small>{selectedPlan === 'free' ? (locale === 'en' ? 'No account or payment required to start.' : '开始体验无需注册，也不会扣款。') : copy.planPriceHint}</small></div>
          <div className="subscription-commit-actions"><button type="button" className="subscription-interest-button subscription-interest-secondary" onClick={() => void saveInterest()} disabled={busy || interestSaved}>{interestSaved ? copy.interestSaved : copy.interestCta}</button><button type="button" className="subscription-interest-button" onClick={() => void startCheckout()} disabled={busy}>{checkoutState === 'pending' ? copy.checkoutPending : checkoutState === 'ready' ? copy.checkoutReady : checkoutState === 'restored' ? copy.checkoutCta : selectedPlan === 'free' ? copy.startTrial : copy.checkoutCta}<ChevronRight aria-hidden="true" /></button></div>
        </div>
        <p className="subscription-privacy-note">{copy.interestPrivacy}</p>

        <div className="subscription-footnote">
          <span>{billingConfigured ? copy.cancelAnytime : copy.billingFootnote}</span>
          {!accountUser && <button type="button" onClick={onRequestAccount}>{copy.savePlanState}</button>}
        </div>
      </div>
    </dialog>
  )
}
