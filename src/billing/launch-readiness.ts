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
  migrationsReady: boolean
}): LaunchReadiness {
  const checks = [
    { key: 'accountDb', ready: input.accountDb, severity: 'blocker' as const, note: 'Account persistence is configured.' },
    { key: 'commerceDb', ready: input.commerceDb, severity: 'blocker' as const, note: 'Billing persistence is configured.' },
    { key: 'webhookSecret', ready: input.webhookSecret, severity: 'blocker' as const, note: 'Signed payment callbacks are configured.' },
    { key: 'siteUrl', ready: input.siteUrl, severity: 'warning' as const, note: 'Canonical origin is configured.' },
    { key: 'sessionSecret', ready: input.sessionSecret, severity: 'blocker' as const, note: 'Session signing secret is configured.' },
    { key: 'artworkBucket', ready: input.artworkBucket, severity: 'warning' as const, note: 'Cloud sketchbook storage is configured.' },
    { key: 'migrationsReady', ready: input.migrationsReady, severity: 'blocker' as const, note: 'All account and billing migrations are applied.' },
  ]
  return { ready: checks.every(check => check.ready || check.severity === 'warning'), checks }
}
