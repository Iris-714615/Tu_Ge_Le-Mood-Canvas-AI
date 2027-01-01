export function normalizeIdempotencyKey(value: unknown, fallback: string): string {
  const candidate = typeof value === 'string' ? value.trim() : ''
  if (candidate && candidate.length <= 160 && /^[A-Za-z0-9._:-]+$/.test(candidate)) return candidate
  return fallback.slice(0, 160)
}

export function membershipInterestKey(userId: string, planId: string, cadence: string): string {
  return `membership:${userId}:${planId}:${cadence}`
}

export function hasSameIntent(current: { plan_id?: unknown; cadence?: unknown } | null, planId: string, cadence: string): boolean {
  return current?.plan_id === planId && current?.cadence === cadence
}
