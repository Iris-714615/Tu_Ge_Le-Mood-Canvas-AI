export type CheckoutOrderState = 'created' | 'pending' | 'paid' | 'failed' | 'canceled' | 'refunded'
export type CheckoutOrderCadence = 'monthly' | 'annual'

export type CheckoutOrderIntent = {
  id: string
  accountId: string
  planId: string
  cadence: CheckoutOrderCadence
  amountCents: number
  currency: 'CNY'
  state: CheckoutOrderState
  provider: string
  providerRef: string | null
  providerSessionId: string | null
  checkoutUrl: string | null
  checkoutUrlExpiresAt: number | null
  providerErrorCode: string | null
  sessionCreatedAt: number | null
  idempotencyKey: string
  createdAt: number
  updatedAt: number
}

export type CheckoutOrderRow = {
  id: string
  account_id: string
  plan_id: string
  cadence: CheckoutOrderCadence
  amount_cents: number
  currency: string
  state: CheckoutOrderState
  provider: string
  provider_ref?: string | null
  provider_session_id?: string | null
  checkout_url?: string | null
  checkout_url_expires_at?: number | null
  provider_error_code?: string | null
  session_created_at?: number | null
  idempotency_key: string
  created_at: number
  updated_at: number
}

const retryableStates: ReadonlySet<CheckoutOrderState> = new Set(['created', 'failed', 'canceled'])
const terminalStates: ReadonlySet<CheckoutOrderState> = new Set(['paid', 'refunded'])

export function createCheckoutOrderId(): string {
  return `ord_${crypto.randomUUID().replaceAll('-', '')}`
}

export function createCheckoutOrderIntent(input: {
  accountId: string
  planId: string
  cadence: CheckoutOrderCadence
  amountCents: number
  idempotencyKey: string
  now?: number
  provider?: string
  id?: string
}): CheckoutOrderIntent {
  const now = input.now ?? Date.now()
  return {
    id: input.id ?? createCheckoutOrderId(),
    accountId: input.accountId,
    planId: input.planId,
    cadence: input.cadence,
    amountCents: input.amountCents,
    currency: 'CNY',
    state: 'created',
    provider: input.provider ?? 'pending',
    providerRef: null,
    providerSessionId: null,
    checkoutUrl: null,
    checkoutUrlExpiresAt: null,
    providerErrorCode: null,
    sessionCreatedAt: null,
    idempotencyKey: input.idempotencyKey,
    createdAt: now,
    updatedAt: now,
  }
}

export function mapCheckoutOrderRow(row: CheckoutOrderRow | null): CheckoutOrderIntent | null {
  if (!row) return null
  if (row.currency !== 'CNY') throw new Error('unsupported_order_currency')
  return {
    id: row.id,
    accountId: row.account_id,
    planId: row.plan_id,
    cadence: row.cadence,
    amountCents: Number(row.amount_cents),
    currency: row.currency,
    state: row.state,
    provider: row.provider,
    providerRef: row.provider_ref ?? null,
    providerSessionId: row.provider_session_id ?? null,
    checkoutUrl: row.checkout_url ?? null,
    checkoutUrlExpiresAt: row.checkout_url_expires_at == null ? null : Number(row.checkout_url_expires_at),
    providerErrorCode: row.provider_error_code ?? null,
    sessionCreatedAt: row.session_created_at == null ? null : Number(row.session_created_at),
    idempotencyKey: row.idempotency_key,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

export function canRetryCheckoutOrder(order: Pick<CheckoutOrderIntent, 'state'> | null | undefined): boolean {
  return Boolean(order && retryableStates.has(order.state))
}

export function isTerminalCheckoutOrder(order: Pick<CheckoutOrderIntent, 'state'> | null | undefined): boolean {
  return Boolean(order && terminalStates.has(order.state))
}

export function checkoutOrderNextAction(order: Pick<CheckoutOrderIntent, 'state'> | null | undefined): 'connect_payment' | 'await_payment' | 'continue' | 'retry' | 'contact_support' | 'none' {
  if (!order) return 'none'
  if (order.state === 'created') return 'connect_payment'
  if (order.state === 'pending') return 'await_payment'
  if (order.state === 'paid') return 'continue'
  if (order.state === 'failed' || order.state === 'canceled') return 'retry'
  if (order.state === 'refunded') return 'contact_support'
  return 'none'
}
