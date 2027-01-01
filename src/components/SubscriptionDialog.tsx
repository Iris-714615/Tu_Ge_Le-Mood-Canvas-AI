import { Check, ChevronRight, CreditCard, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  PRODUCT_PLANS,
  TRIAL_CREDITS,
  createTrialEntitlement,
  consumeCredits,
  formatPlanPrice,
  isTrialActive,
  planById,
  type ProductEntitlement,
  type ProductPlanId,
} from '../account-entitlements'
import { productCopy, type ProductLocale } from '../product-locale'
import type { AccountUser } from './AccountDialog'

type SubscriptionDialogProps = {
  locale: ProductLocale
  open: boolean
  accountUser?: AccountUser | null
  onClose: () => void
  onRequestAccount?: () => void
  onEntitlementChange?: (entitlement: ProductEntitlement) => void
}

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

function daysLeft(value: ProductEntitlement | null) {
  if (!value?.trialEndsAt) return 0
  return Math.max(0, Math.ceil((value.trialEndsAt - Date.now()) / 86_400_000))
}

export function readProductEntitlement(ownerId: string) {
  if (typeof window === 'undefined') return null
  return readEntitlement(ownerId)
}

export function consumeProductCredits(ownerId: string, units = 1) {
  if (typeof window === 'undefined') return null
  const current = readEntitlement(ownerId)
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
  const [notice, setNotice] = useState('')
  const [billingConfigured, setBillingConfigured] = useState(false)
  const [busy, setBusy] = useState(false)
  const activePlan = useMemo(() => planById(entitlement?.planId), [entitlement?.planId])

  useEffect(() => {
    if (!open) return
    setNotice('')
    setEntitlement(readEntitlement(ownerId))
    setNotice('')
    fetch('/api/account/entitlements', { credentials: 'same-origin', cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(value => {
        setBillingConfigured(Boolean(value?.billingConfigured))
        if (value?.entitlement) {
          saveProductEntitlement(value.entitlement as ProductEntitlement)
          setEntitlement(value.entitlement as ProductEntitlement)
        }
      })
      .catch(() => setBillingConfigured(false))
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

  function requestPlan(planId: ProductPlanId) {
    setSelectedPlan(planId)
    if (planId === 'free') {
      void startTrial()
      return
    }
    setNotice(billingConfigured ? copy.checkoutNotReady : copy.billingPreview)
    if (!accountUser) onRequestAccount?.()
  }

  if (!open) return null
  const trialActive = isTrialActive(entitlement)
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
            <small>{trialActive ? copy.trialDays.replace('{days}', String(daysLeft(entitlement))) : copy.creditsAvailable}</small>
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

        <div className="subscription-section-heading">
          <div><span>{copy.planEyebrow}</span><h3>{copy.choosePlan}</h3></div>
          <small>{copy.cancelAnytime}</small>
        </div>
        <div className="subscription-plans">
          {PRODUCT_PLANS.filter(plan => plan.id !== 'free').map(plan => {
            const selected = selectedPlan === plan.id
            return (
              <button type="button" key={plan.id} className={`subscription-plan ${selected ? 'is-selected' : ''} ${plan.recommended ? 'is-recommended' : ''}`} onClick={() => requestPlan(plan.id)} aria-pressed={selected}>
                {plan.recommended && <span className="subscription-recommended">{copy.recommended}</span>}
                <span className="subscription-plan-top"><span>{locale === 'en' ? plan.nameEn : plan.name}</span><strong>{formatPlanPrice(plan, locale)}</strong></span>
                <span className="subscription-plan-credit"><CreditCard aria-hidden="true" /> {plan.monthlyCredits} {copy.creditsPerMonth}</span>
                <span className="subscription-plan-features">
                  {(locale === 'en' ? plan.featuresEn : plan.features).map(feature => <span key={feature}><Check aria-hidden="true" />{feature}</span>)}
                </span>
                <span className="subscription-plan-action">{copy.selectPlan}<ChevronRight aria-hidden="true" /></span>
              </button>
            )
          })}
        </div>

        <div className="subscription-footnote">
          <span>{copy.billingFootnote}</span>
          {!accountUser && <button type="button" onClick={onRequestAccount}>{copy.savePlanState}</button>}
        </div>
      </div>
    </dialog>
  )
}
