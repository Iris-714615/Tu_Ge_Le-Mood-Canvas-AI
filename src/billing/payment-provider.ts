export type PaymentProviderName = 'pending' | 'waffo' | 'dodo' | 'stripe'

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

export type ProviderCheckoutSession = {
  provider: PaymentProviderName
  providerSessionId: string | null
  checkoutUrl: string | null
  state: 'created' | 'pending' | 'unavailable'
}

export interface PaymentProviderAdapter {
  readonly name: PaymentProviderName
  createCheckoutSession(input: ProviderCheckoutInput): Promise<ProviderCheckoutSession>
}

export class PendingPaymentProvider implements PaymentProviderAdapter {
  readonly name = 'pending' as const

  async createCheckoutSession(): Promise<ProviderCheckoutSession> {
    return { provider: this.name, providerSessionId: null, checkoutUrl: null, state: 'unavailable' }
  }
}

export function resolvePaymentProvider(name: string | undefined): PaymentProviderAdapter {
  if (!name || name === 'pending') return new PendingPaymentProvider()
  return new PendingPaymentProvider()
}
