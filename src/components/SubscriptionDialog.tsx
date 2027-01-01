import { Check, ChevronRight, CreditCard, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  PRODUCT_PLANS,
  TRIAL_CREDITS,
  createTrialEntitlement,
  consumeCredits,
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

type SubscriptionDialogProps = {
  locale: ProductLocale
  open: boolean
  accountUser?: AccountUser | null
  onClose: () => void
  onRequestAccount?: () => void
  onEntitlementChange?: (entitlement: ProductEntitlement) => void
}

type BillingCadence = 'monthly' | 'annual'

const STORAGE_PREFIX = 'tugele-entitlement-v1:'

function readEntitlement(ownerId: string): ProductEntitlement | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_PREFIX + ownerId) || 'null') as ProductEntitlement | null
    return value?.version === 1 && value.ownerId === ownerId ? value : null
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
  const [interestSaved, setInterestSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const activePlan = useMemo(() => planById(entitlement?.planId), [entitlement?.planId])
  const chosenPlan = useMemo(() => planById(selectedPlan), [selectedPlan])
  const conversion = trialConversionMessage(entitlement, locale)

  useEffect(() => {
    if (!open) return
    setNotice('')
    setInterestSaved(false)
    setEntitlement(readEntitlement(ownerId))
    Promise.all([
      fetch('/api/account/entitlements', { credentials: 'same-origin', cache: 'no-store' }).then(response => response.ok ? response.json() : null),
      fetch('/api/account/membership-interest', { credentials: 'same-origin', cache: 'no-store' }).then(response => response.ok ? response.json() : null),
    ]).then(([entitlementBody, interestBody]) => {
      setBillingConfigured(Boolean(entitlementBody?.billingConfigured))
      if (entitlementBody?.entitlement) {
        saveProductEntitlement(entitlementBody.entitlement as ProductEntitlement)
        setEntitlement(entitlementBody.entitlement as ProductEntitlement)
      }
      if (interestBody?.interest?.plan_id && ['gentle', 'deep'].includes(interestBody.interest.plan_id)) {
        setSelectedPlan(interestBody.interest.plan_id as ProductPlanId)
        setCadence(interestBody.interest.cadence === 'annual' ? 'annual' : 'monthly')
        setInterestSaved(true)
      }
    }).catch(() => setBillingConfigured(false))
  }, [open, ownerId])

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
  }

  async function saveInterest() {
    if (selectedPlan === 'free') {
      await startTrial()
      return
    }
    if (!accountUser) {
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

        {!entitlement && (
          <div className="subscription-trial-banner">
            <div><strong>{copy.trialBannerTitle}</strong><span>{copy.trialBannerText.replace('{credits}', String(TRIAL_CREDITS))}</span></div>
            <button type="button" className="subscription-trial-button" onClick={() => void startTrial()} disabled={busy}>{copy.startTrial}<ChevronRight aria-hidden="true" /></button>
          </div>
        )}

        {notice && <p className="subscription-notice" role="status">{notice}</p>}
        {conversion && <aside className="subscription-conversion-hint" role="note"><strong>{conversion.title}</strong><span>{conversion.body}</span></aside>}

        <div className="subscription-section-heading">
          <div><span>{copy.planEyebrow}</span><h3>{copy.choosePlan}</h3></div>
          <fieldset className="subscription-cadence">
            <legend className="sr-only">{locale === 'en' ? 'Billing cadence' : '计费周期'}</legend>
            <button type="button" className={cadence === 'monthly' ? 'is-active' : ''} onClick={() => { setCadence('monthly'); setInterestSaved(false) }}>{copy.monthly}</button>
            <button type="button" className={cadence === 'annual' ? 'is-active' : ''} onClick={() => { setCadence('annual'); setInterestSaved(false) }}>{copy.annual}<em>{copy.annualSave}</em></button>
          </fieldset>
        </div>
        <div className="subscription-plan-grid">
          {visiblePlans.map(plan => {
            const selected = selectedPlan === plan.id
            const isFree = plan.id === 'free'
            return (
              <button type="button" key={plan.id} className={`subscription-plan ${selected ? 'is-selected' : ''} ${plan.recommended ? 'is-recommended' : ''} ${isFree ? 'is-free' : ''}`} onClick={() => selectPlan(plan.id)} aria-pressed={selected}>
                <span className="subscription-plan-badge">{isFree ? (locale === 'en' ? 'Start here' : '第一次使用从这里开始') : plan.id === 'gentle' ? (locale === 'en' ? 'For a steady habit' : '适合稳定使用') : copy.recommended}</span>
                <span className="subscription-plan-top"><span>{locale === 'en' ? plan.nameEn : plan.name}</span><strong>{formatPlanPrice(plan, locale, cadence)}</strong></span>
                {cadence === 'annual' && !isFree && <small className="subscription-plan-annual">{locale === 'en' ? `¥${((plan.annualPriceCents || 0) / 100).toFixed(0)} billed yearly · save 2 months` : `年付 ¥${((plan.annualPriceCents || 0) / 100).toFixed(0)} · 相当于免 2 个月`}</small>}
                <span className="subscription-plan-credit"><CreditCard aria-hidden="true" /> {plan.monthlyCredits} {copy.creditsPerMonth}</span>
                <span className="subscription-plan-fit">{isFree ? (locale === 'en' ? 'Try the complete reading with no sign-up.' : '不用注册，先完整体验一次读画。') : plan.id === 'gentle' ? (locale === 'en' ? 'A calm monthly rhythm for personal sketchbooks.' : '适合个人画册和每周几次的稳定使用。') : (locale === 'en' ? 'For people who want richer continuity and follow-ups.' : '适合希望持续理解情绪、反复追问的人。')}</span>
                <span className="subscription-plan-features">
                  {(locale === 'en' ? plan.featuresEn : plan.features).map(feature => <span key={feature}><Check aria-hidden="true" />{feature}</span>)}
                </span>
                <span className="subscription-plan-action">{selected ? (isFree ? (locale === 'en' ? 'Current entry' : '当前入口') : copy.planSelected) : (isFree ? (locale === 'en' ? 'Use free reading' : '免费体验') : copy.selectPlan)}<ChevronRight aria-hidden="true" /></span>
              </button>
            )
          })}
        </div>

        <div className="subscription-commit-bar">
          <div><span>{locale === 'en' ? 'Your choice' : '你的选择'}</span><strong>{locale === 'en' ? chosenPlan.nameEn : chosenPlan.name} · {formatPlanPrice(chosenPlan, locale, cadence)}</strong><small>{selectedPlan === 'free' ? (locale === 'en' ? 'No account or payment required to start.' : '开始体验无需注册，也不会扣款。') : copy.planPriceHint}</small></div>
          <button type="button" className="subscription-interest-button" onClick={() => void saveInterest()} disabled={busy || interestSaved}>{interestSaved ? copy.interestSaved : copy.interestCta}<ChevronRight aria-hidden="true" /></button>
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

