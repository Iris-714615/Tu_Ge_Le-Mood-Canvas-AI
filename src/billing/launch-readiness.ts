import type { D1DatabaseLike } from '../kernel/runtime-config'

export async function settlementSchemaReady(account?: D1DatabaseLike, commerce?: D1DatabaseLike): Promise<boolean> {
  if (!account || !commerce) return false
  try {
    await Promise.all([
      commerce.prepare('SELECT o.provider_occurred_at, o.checkout_url_expires_at, c.grant_key, c.payment_intent_id, c.refunded_at, s.status FROM app_checkout_orders o, app_billing_cycles c, app_billing_subscriptions s LIMIT 0').all(),
      account.prepare('SELECT l.remaining, a.consume_id, u.id, s.expires_at, e.credits FROM app_credit_lots l, app_credit_allocations a, app_users u, app_sessions s, app_entitlements e LIMIT 0').all(),
    ])
    return true
  } catch { return false }
}

export type LaunchReadiness = {
  ready: boolean
  checks: { key: string; ready: boolean; severity: 'blocker' | 'warning'; note: string }[]
}

export function evaluateLaunchReadiness(input: {
  accountDb: boolean
  commerceDb: boolean
  webhookSecret: boolean
  siteUrl: boolean
  sessionSecret: boolean
  artworkBucket: boolean
  livePayment: boolean
  publicReading: boolean
  migrationsReady: boolean
}): LaunchReadiness {
  const checks = [
    { key: 'accountDb', ready: input.accountDb, severity: 'blocker' as const, note: 'Account persistence is configured.' },
    { key: 'commerceDb', ready: input.commerceDb, severity: 'blocker' as const, note: 'Billing persistence is configured.' },
    { key: 'webhookSecret', ready: input.webhookSecret, severity: 'blocker' as const, note: 'Signed payment callbacks are configured.' },
    { key: 'siteUrl', ready: input.siteUrl, severity: 'warning' as const, note: 'Canonical origin is configured.' },
    { key: 'sessionSecret', ready: input.sessionSecret, severity: 'blocker' as const, note: 'Session signing secret is configured.' },
    { key: 'artworkBucket', ready: input.artworkBucket, severity: 'warning' as const, note: 'Cloud sketchbook storage is configured.' },
    { key: 'livePayment', ready: input.livePayment, severity: 'blocker' as const, note: 'Live checkout and matching signed webhooks are configured.' },
    { key: 'publicReading', ready: input.publicReading, severity: 'blocker' as const, note: 'Reading is available outside local development.' },
    { key: 'migrationsReady', ready: input.migrationsReady, severity: 'blocker' as const, note: 'Migration status is confirmed and the settlement schema is readable.' },
  ]
  return { ready: checks.every(check => check.ready || check.severity === 'warning'), checks }
}
