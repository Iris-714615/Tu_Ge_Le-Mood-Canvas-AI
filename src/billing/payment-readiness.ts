import { isPaymentChannelCheckoutReady } from '../kernel/payment-channel'
import {
  isPaymentProviderName,
  providerConfigurationReady,
  selectConfiguredProvider,
  type PaymentProviderEnvironment,
  type PaymentProviderName,
} from './payment-provider'

export type PaymentEnvironment = 'test' | 'live' | 'unset'
export type PaymentReadinessStatus = 'ready' | 'setup_required' | 'adapter_pending' | 'demo_locked' | 'storage_missing'
export type PaymentReadinessBlocker =
  | 'none'
  | 'demo_locked'
  | 'commerce_storage_missing'
  | 'provider_not_selected'
  | 'provider_not_configured'
  | 'checkout_adapter_pending'
  | 'webhook_not_configured'

export type PaymentReadiness = {
  provider: PaymentProviderName
  environment: PaymentEnvironment
  commerceConfigured: boolean
  providerConfigured: boolean
  adapterAvailable: boolean
  checkoutCapable: boolean
  webhookConfigured: boolean
  webhookCapable: boolean
  ready: boolean
  status: PaymentReadinessStatus
  blocker: PaymentReadinessBlocker
  publicMessageCode: 'payment_ready' | 'payment_setup_required' | 'payment_adapter_pending' | 'payment_demo_locked' | 'payment_storage_missing'
  adminDiagnosticCode: string
}

export type PaymentReadinessInput = PaymentProviderEnvironment & {
  commerceConfigured?: boolean
  adapterAvailable?: boolean
  selectedProvider?: PaymentProviderName
}

function environmentOf(env: PaymentProviderEnvironment): PaymentEnvironment {
  return env.COMMERCE_MODE === 'live' || env.COMMERCE_MODE === 'test' ? env.COMMERCE_MODE : 'unset'
}

function isDemoLocked(env: PaymentProviderEnvironment): boolean {
  return env.OFFICIAL_DEMO === 'true' || env.MEDIA_OWNER_MODE === 'true' || env.TEST_PROTECTION === 'true'
}

export function evaluatePaymentReadiness(input: PaymentReadinessInput): PaymentReadiness {
  const commerceConfigured = input.commerceConfigured ?? Boolean(input.COMMERCE_DB)
  const provider = input.selectedProvider ?? selectConfiguredProvider(input)
  const demoLocked = isDemoLocked(input)
  const providerConfigured = provider !== 'pending' && providerConfigurationReady(input, provider)
  const adapterAvailable = input.adapterAvailable ?? false
  const webhookSecret = provider === 'stripe' ? input.STRIPE_WEBHOOK_SECRET : input.COMMERCE_WEBHOOK_SECRET
  const webhookConfigured = commerceConfigured && Boolean(webhookSecret)
  const checkoutCapable = !demoLocked && commerceConfigured && providerConfigured && adapterAvailable
  const webhookCapable = !demoLocked && commerceConfigured && providerConfigured && webhookConfigured

  let status: PaymentReadinessStatus = 'ready'
  let blocker: PaymentReadinessBlocker = 'none'
  let publicMessageCode: PaymentReadiness['publicMessageCode'] = 'payment_ready'
  let adminDiagnosticCode = 'ready'

  if (demoLocked) {
    status = 'demo_locked'
    blocker = 'demo_locked'
    publicMessageCode = 'payment_demo_locked'
    adminDiagnosticCode = 'demo_mode_locked'
  } else if (!commerceConfigured) {
    status = 'storage_missing'
    blocker = 'commerce_storage_missing'
    publicMessageCode = 'payment_storage_missing'
    adminDiagnosticCode = 'commerce_storage_missing'
  } else if (provider === 'pending') {
    status = 'setup_required'
    blocker = 'provider_not_selected'
    publicMessageCode = 'payment_setup_required'
    adminDiagnosticCode = 'provider_not_selected'
  } else if (!providerConfigured || !isPaymentChannelCheckoutReady(input, provider)) {
    status = 'setup_required'
    blocker = 'provider_not_configured'
    publicMessageCode = 'payment_setup_required'
    adminDiagnosticCode = `${provider}_configuration_incomplete`
  } else if (!adapterAvailable) {
    status = 'adapter_pending'
    blocker = 'checkout_adapter_pending'
    publicMessageCode = 'payment_adapter_pending'
    adminDiagnosticCode = `${provider}_adapter_unavailable`
  } else if (!webhookConfigured) {
    status = 'setup_required'
    blocker = 'webhook_not_configured'
    publicMessageCode = 'payment_setup_required'
    adminDiagnosticCode = provider === 'stripe' ? 'stripe_webhook_secret_missing' : 'commerce_webhook_secret_missing'
  }

  const ready = checkoutCapable && webhookCapable && status === 'ready'
  return {
    provider,
    environment: environmentOf(input),
    commerceConfigured,
    providerConfigured,
    adapterAvailable,
    checkoutCapable,
    webhookConfigured,
    webhookCapable,
    ready,
    status,
    blocker,
    publicMessageCode,
    adminDiagnosticCode,
  }
}

export function publicPaymentReadiness(readiness: PaymentReadiness) {
  return {
    provider: readiness.provider,
    environment: readiness.environment,
    checkoutCapable: readiness.checkoutCapable,
    webhookCapable: readiness.webhookCapable,
    ready: readiness.ready,
    status: readiness.status,
    publicMessageCode: readiness.publicMessageCode,
  }
}

export function paymentReadinessFromEnvironment(env: PaymentProviderEnvironment, options?: Omit<PaymentReadinessInput, keyof PaymentProviderEnvironment>) {
  return evaluatePaymentReadiness({ ...env, ...options })
}

export function isPaymentReadinessProvider(value: unknown): value is PaymentProviderName {
  return value === 'pending' || isPaymentProviderName(value)
}

// Only Stripe has an implemented checkout adapter. Do not treat configured
// credentials for a placeholder provider as a working checkout.
export function membershipPaymentReadiness(env: PaymentProviderEnvironment) {
  return evaluatePaymentReadiness({ ...env, adapterAvailable: selectConfiguredProvider(env) === 'stripe' })
}
