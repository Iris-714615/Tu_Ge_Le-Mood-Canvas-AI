import { providerConfigurationReady, type PaymentProviderEnvironment } from '../billing/payment-provider'

/**
 * Compatibility boundary for callers that only need checkout configuration.
 * The richer lifecycle result lives in billing/payment-readiness.ts.
 */
export function isPaymentChannelCheckoutReady(
  env: PaymentProviderEnvironment,
  provider: string,
): boolean {
  return providerConfigurationReady(env, provider)
}
