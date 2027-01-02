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
  | 'provider_request_invalid'
  | 'provider_request_failed'
  | 'provider_response_invalid'
  | 'provider_timeout'

export type ProviderSubscriptionMutation = {
  state: 'updated' | 'unavailable'
  subscriptionId: string | null
  status: string | null
  cancelAtPeriodEnd: boolean | null
  currentPeriodStart?: number | null
  currentPeriodEnd?: number | null
  errorCode?: ProviderCheckoutFailureCode
}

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
  setSubscriptionCancelAtPeriodEnd?(subscriptionId: string, cancelAtPeriodEnd: boolean): Promise<ProviderSubscriptionMutation>
}

export class PendingPaymentProvider implements PaymentProviderAdapter {
  readonly name = 'pending' as const

  async createCheckoutSession(): Promise<ProviderCheckoutSession> {
    return { provider: this.name, providerSessionId: null, checkoutUrl: null, state: 'unavailable', errorCode: 'provider_not_selected' }
  }

  async setSubscriptionCancelAtPeriodEnd(): Promise<ProviderSubscriptionMutation> {
    return { state: 'unavailable', subscriptionId: null, status: null, cancelAtPeriodEnd: null, errorCode: 'provider_not_selected' }
  }
}

/**
 * Keeps configured but not yet implemented gateways explicit. The checkout
 * route can report a safe setup state instead of pretending a gateway exists.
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

  async setSubscriptionCancelAtPeriodEnd(): Promise<ProviderSubscriptionMutation> {
    return { state: 'unavailable', subscriptionId: null, status: null, cancelAtPeriodEnd: null, errorCode: 'provider_adapter_unavailable' }
  }
}

type FetchLike = typeof fetch

type StripePaymentProviderOptions = {
  fetchImpl?: FetchLike
  apiBaseUrl?: string
  timeoutMs?: number
}

type StripeCheckoutResponse = {
  id?: unknown
  url?: unknown
  expires_at?: unknown
}

const STRIPE_API_BASE_URL = 'https://api.stripe.com/v1'
const STRIPE_SESSION_ID_RE = /^cs_[A-Za-z0-9_]+$/
const STRIPE_SUBSCRIPTION_ID_RE = /^sub_[A-Za-z0-9_]+$/
const MAX_STRIPE_RESPONSE_BYTES = 256_000
const DEFAULT_STRIPE_TIMEOUT_MS = 8_000

function unavailableStripeSession(errorCode: ProviderCheckoutFailureCode): ProviderCheckoutSession {
  return {
    provider: 'stripe',
    providerSessionId: null,
    checkoutUrl: null,
    state: 'unavailable',
    errorCode,
  }
}

function validCheckoutInput(input: ProviderCheckoutInput): boolean {
  return Boolean(
    input.orderId &&
      input.accountId &&
      input.planId &&
      (input.cadence === 'monthly' || input.cadence === 'annual') &&
      Number.isInteger(input.amountCents) &&
      input.amountCents > 0 &&
      input.amountCents <= 10_000_000 &&
      input.currency === 'CNY' &&
      isSafeCheckoutUrl(input.successUrl) &&
      isSafeCheckoutUrl(input.cancelUrl),
  )
}

function stripeProductName(input: ProviderCheckoutInput): string {
  return `Tu Ge Le ${input.planId} ${input.cadence}`
}

function buildStripeCheckoutBody(input: ProviderCheckoutInput): URLSearchParams {
  const params = new URLSearchParams()
  params.set('mode', 'subscription')
  params.set('success_url', input.successUrl)
  params.set('cancel_url', input.cancelUrl)
  params.set('client_reference_id', input.orderId)
  params.set('line_items[0][quantity]', '1')
  params.set('line_items[0][price_data][currency]', input.currency.toLowerCase())
  params.set('line_items[0][price_data][unit_amount]', String(input.amountCents))
  params.set('line_items[0][price_data][product_data][name]', stripeProductName(input))
  params.set('line_items[0][price_data][recurring][interval]', input.cadence === 'annual' ? 'year' : 'month')
  params.set('metadata[order_id]', input.orderId)
  params.set('metadata[account_id]', input.accountId)
  params.set('metadata[plan_id]', input.planId)
  params.set('metadata[cadence]', input.cadence)
  params.set('subscription_data[metadata][order_id]', input.orderId)
  params.set('subscription_data[metadata][account_id]', input.accountId)
  params.set('subscription_data[metadata][plan_id]', input.planId)
  params.set('subscription_data[metadata][cadence]', input.cadence)
  params.set('payment_intent_data[metadata][order_id]', input.orderId)
  params.set('payment_intent_data[metadata][account_id]', input.accountId)
  params.set('payment_intent_data[metadata][plan_id]', input.planId)
  params.set('payment_intent_data[metadata][cadence]', input.cadence)
  return params
}

function safeApiBaseUrl(value: string | undefined): string {
  if (!value) return STRIPE_API_BASE_URL
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.pathname !== '/v1' || url.search) return STRIPE_API_BASE_URL
    return url.origin + url.pathname
  } catch {
    return STRIPE_API_BASE_URL
  }
}

export class StripePaymentProvider implements PaymentProviderAdapter {
  readonly name = 'stripe' as const
  private readonly secretKey: string
  private readonly fetchImpl: FetchLike
  private readonly apiBaseUrl: string
  private readonly timeoutMs: number

  constructor(secretKey: string, options: StripePaymentProviderOptions = {}) {
    this.secretKey = secretKey
    this.fetchImpl = options.fetchImpl ?? fetch
    this.apiBaseUrl = safeApiBaseUrl(options.apiBaseUrl)
    this.timeoutMs = Number.isFinite(options.timeoutMs) && Number(options.timeoutMs) > 0 ? Math.min(Number(options.timeoutMs), 30_000) : DEFAULT_STRIPE_TIMEOUT_MS
  }

  async createCheckoutSession(input: ProviderCheckoutInput): Promise<ProviderCheckoutSession> {
    if (!this.secretKey || !validCheckoutInput(input)) return unavailableStripeSession('provider_request_invalid')

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const response = await this.fetchImpl(`${this.apiBaseUrl}/checkout/sessions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Idempotency-Key': `tugele-${input.orderId}`,
        },
        body: buildStripeCheckoutBody(input),
        signal: controller.signal,
      })
      if (!response.ok) return unavailableStripeSession('provider_request_failed')
      const text = await response.text()
      if (text.length > MAX_STRIPE_RESPONSE_BYTES) return unavailableStripeSession('provider_response_invalid')
      let payload: StripeCheckoutResponse
      try {
        payload = JSON.parse(text) as StripeCheckoutResponse
      } catch {
        return unavailableStripeSession('provider_response_invalid')
      }
      if (typeof payload.id !== 'string' || !STRIPE_SESSION_ID_RE.test(payload.id) || !isSafeCheckoutUrl(payload.url)) {
        return unavailableStripeSession('provider_response_invalid')
      }
      const expiresAt = typeof payload.expires_at === 'number' && Number.isFinite(payload.expires_at) ? Math.round(payload.expires_at * 1000) : null
      return { provider: 'stripe', providerSessionId: payload.id, checkoutUrl: payload.url, state: 'created', expiresAt }
    } catch (error) {
      const errorName = error instanceof Error ? error.name : typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : ''
      return unavailableStripeSession(errorName === 'AbortError' ? 'provider_timeout' : 'provider_request_failed')
    } finally {
      clearTimeout(timeout)
    }
  }

  async setSubscriptionCancelAtPeriodEnd(subscriptionId: string, cancelAtPeriodEnd: boolean): Promise<ProviderSubscriptionMutation> {
    if (!this.secretKey || !STRIPE_SUBSCRIPTION_ID_RE.test(subscriptionId)) return { state: 'unavailable', subscriptionId: null, status: null, cancelAtPeriodEnd: null, errorCode: 'provider_request_invalid' }
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const body = new URLSearchParams({ cancel_at_period_end: cancelAtPeriodEnd ? 'true' : 'false' })
      const response = await this.fetchImpl(`${this.apiBaseUrl}/subscriptions/${encodeURIComponent(subscriptionId)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': `tugele-subscription-${subscriptionId}-${cancelAtPeriodEnd ? 'cancel' : 'resume'}` },
        body,
        signal: controller.signal,
      })
      if (!response.ok) return { state: 'unavailable', subscriptionId, status: null, cancelAtPeriodEnd: null, errorCode: 'provider_request_failed' }
      const text = await response.text()
      if (text.length > MAX_STRIPE_RESPONSE_BYTES) return { state: 'unavailable', subscriptionId, status: null, cancelAtPeriodEnd: null, errorCode: 'provider_response_invalid' }
      let payload: Record<string, unknown>
      try { payload = JSON.parse(text) as Record<string, unknown> } catch { return { state: 'unavailable', subscriptionId, status: null, cancelAtPeriodEnd: null, errorCode: 'provider_response_invalid' } }
      if (payload.id !== subscriptionId || typeof payload.cancel_at_period_end !== 'boolean') return { state: 'unavailable', subscriptionId, status: null, cancelAtPeriodEnd: null, errorCode: 'provider_response_invalid' }
      const epoch = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value * 1000 : null
      return { state: 'updated', subscriptionId, status: typeof payload.status === 'string' ? payload.status : null, cancelAtPeriodEnd: payload.cancel_at_period_end, currentPeriodStart: epoch(payload.current_period_start), currentPeriodEnd: epoch(payload.current_period_end) }
    } catch (error) {
      const errorName = error instanceof Error ? error.name : typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : ''
      return { state: 'unavailable', subscriptionId, status: null, cancelAtPeriodEnd: null, errorCode: errorName === 'AbortError' ? 'provider_timeout' : 'provider_request_failed' }
    } finally {
      clearTimeout(timeout)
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

export function resolvePaymentProvider(name: string | undefined, env: PaymentProviderEnvironment = {}): PaymentProviderAdapter {
  if (!name || name === 'pending') return new PendingPaymentProvider()
  if (name === 'stripe' && providerConfigurationReady(env, 'stripe')) {
    return new StripePaymentProvider(String(env.STRIPE_SECRET_KEY), { apiBaseUrl: typeof env.STRIPE_API_BASE_URL === 'string' ? env.STRIPE_API_BASE_URL : undefined })
  }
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

