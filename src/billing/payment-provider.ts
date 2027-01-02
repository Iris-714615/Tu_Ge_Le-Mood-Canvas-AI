export type PaymentProviderName = 'pending' | 'waffo' | 'dodo' | 'stripe'

export type PaymentProviderEnvironment = Record<string, unknown>

export type ProviderCheckoutInput = {
  orderId: string
  accountId: string
  planId: string
  cadence: 'monthly' | 'annual'
  amountCents: number
  currency: 'CNY'
  successUrl: string
  cancelUrl: string
}

export type ProviderCheckoutFailureCode =
  | 'provider_not_selected'
  | 'provider_not_configured'
  | 'provider_adapter_unavailable'
  | 'provider_session_invalid'
  | 'checkout_url_invalid'

export type ProviderCheckoutSession = {
  provider: PaymentProviderName
  providerSessionId: string | null
  checkoutUrl: string | null
  state: 'created' | 'pending' | 'unavailable'
  errorCode?: ProviderCheckoutFailureCode
  expiresAt?: number | null
}

export interface PaymentProviderAdapter {
  readonly name: PaymentProviderName
  createCheckoutSession(input: ProviderCheckoutInput): Promise<ProviderCheckoutSession>
}

export class PendingPaymentProvider implements PaymentProviderAdapter {
  readonly name = 'pending' as const

  async createCheckoutSession(): Promise<ProviderCheckoutSession> {
    return { provider: this.name, providerSessionId: null, checkoutUrl: null, state: 'unavailable', errorCode: 'provider_not_selected' }
  }
}

/**
 * The built-in gateway SDKs are intentionally not guessed here. This adapter is
 * the explicit boundary until a configured gateway implementation is installed.
 */
export class UnavailablePaymentProvider implements PaymentProviderAdapter {
  readonly name: Exclude<PaymentProviderName, 'pending'>

  constructor(name: Exclude<PaymentProviderName, 'pending'>) {
    this.name = name
  }

  async createCheckoutSession(): Promise<ProviderCheckoutSession> {
    return {
      provider: this.name,
      providerSessionId: null,
      checkoutUrl: null,
      state: 'unavailable',
      errorCode: 'provider_adapter_unavailable',
    }
  }
}

const providerNames: ReadonlySet<string> = new Set(['waffo', 'dodo', 'stripe'])

export function isPaymentProviderName(value: unknown): value is Exclude<PaymentProviderName, 'pending'> {
  return typeof value === 'string' && providerNames.has(value)
}

export function providerConfigurationReady(env: PaymentProviderEnvironment, provider: string): boolean {
  if (env.OFFICIAL_DEMO === 'true' || env.MEDIA_OWNER_MODE === 'true' || env.TEST_PROTECTION === 'true') return false
  if (provider === 'waffo') {
    return env.WAFFO_ENABLED === 'true' && Boolean(env.WAFFO_MERCHANT_ID && env.WAFFO_PRIVATE_KEY && env.WAFFO_STORE_ID)
  }
  if (provider === 'dodo') {
    return env.DODO_ENABLED === 'true' && Boolean(env.DODO_API_KEY && env.DODO_WEBHOOK_SECRET && env.DODO_BUSINESS_ID)
  }
  if (provider === 'stripe') {
    const mode = env.COMMERCE_MODE === 'live' ? 'live' : env.COMMERCE_MODE === 'test' ? 'test' : null
    const secretKey = typeof env.STRIPE_SECRET_KEY === 'string' ? env.STRIPE_SECRET_KEY : ''
    const webhookSecret = typeof env.STRIPE_WEBHOOK_SECRET === 'string' ? env.STRIPE_WEBHOOK_SECRET : ''
    return env.STRIPE_ENABLED === 'true' && Boolean(mode) && secretKey.startsWith(mode === 'live' ? 'sk_live_' : 'sk_test_') && webhookSecret.startsWith('whsec_')
  }
  return false
}

export function selectConfiguredProvider(env: PaymentProviderEnvironment): PaymentProviderName {
  if (env.OFFICIAL_DEMO === 'true' || env.MEDIA_OWNER_MODE === 'true' || env.TEST_PROTECTION === 'true') return 'pending'
  const explicit = typeof env.PAYMENT_PROVIDER === 'string' ? env.PAYMENT_PROVIDER.trim().toLowerCase() : ''
  if (isPaymentProviderName(explicit)) return explicit
  for (const provider of ['waffo', 'dodo', 'stripe'] as const) {
    if (providerConfigurationReady(env, provider)) return provider
  }
  return 'pending'
}

export function resolvePaymentProvider(name: string | undefined): PaymentProviderAdapter {
  if (!name || name === 'pending') return new PendingPaymentProvider()
  if (isPaymentProviderName(name)) return new UnavailablePaymentProvider(name)
  return new PendingPaymentProvider()
}

export function isSafeCheckoutUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 12 || value.length > 2048) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash
  } catch {
    return false
  }
}

export function normalizeProviderCheckoutSession(session: ProviderCheckoutSession): ProviderCheckoutSession {
  if (session.state !== 'created') return session
  if (!session.providerSessionId || !isSafeCheckoutUrl(session.checkoutUrl)) {
    return {
      ...session,
      providerSessionId: null,
      checkoutUrl: null,
      state: 'unavailable',
      errorCode: isSafeCheckoutUrl(session.checkoutUrl) ? 'provider_session_invalid' : 'checkout_url_invalid',
    }
  }
  return { ...session, checkoutUrl: session.checkoutUrl, expiresAt: session.expiresAt ?? null }
}

export async function createNormalizedCheckoutSession(adapter: PaymentProviderAdapter, input: ProviderCheckoutInput): Promise<ProviderCheckoutSession> {
  return normalizeProviderCheckoutSession(await adapter.createCheckoutSession(input))
}
