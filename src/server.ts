import handler from '@tanstack/react-start/server-entry'
import { localeRedirect, pageLocales, publicHref } from './locale-paths'
import { starter } from './starter-meta'
;(globalThis as { __A7S_STARTER_NAME__?: string }).__A7S_STARTER_NAME__ = starter.name
import { assets, modes, resultAssets, type Asset, type StudioMode } from './catalog'
import { installed } from './features'
import { generateDemo } from './live-provider'
import { agentGuide } from './agent-docs'
import { mcpResponse } from './mcp'
import { json, jsonHeaders, readJson, withRequestBodyLimit } from './request'
import { checkRateLimit, rateLimitResponse, type RateLimitEnv } from './rate-limit'
import { turnstilePublicSiteKey, type TurnstileEnv } from './turnstile'
import {
  renderLlmsTxt,
  renderRobotsTxt,
  renderSitemapXml,
  resolvePublicOrigin,
  setServerRequestOriginProvider,
  shouldNoIndex,
  type SitemapEntry,
} from './seo'
import { officialDemo, siteSeo, siteTheme, testProtection } from './studio/site'
import { resolveAdminPrincipal, type AdminEnv } from './admin/auth'
import { installAdminAgentAuthenticator } from './admin/control-plane/auth'
import type { AdminOperationRegistry } from './admin/control-plane/registry'
import { matchPermission } from './admin/control-plane/ceiling'
import type { AdminDatabase, ErasedAdminOperationSpec } from './admin/control-plane/contracts'
import { handleOwnerControlPlaneRequest, isOwnerControlPlanePath } from './admin/control-plane/http'
import { ADMIN_PRIVATE_HEADERS, handleAdminApiRequest } from './admin/control-plane/http-adapter'
import { recordClientEvent } from './admin/events'
import { createAdminOperationRegistry } from './admin/operations/index'
import { panel } from './admin/route'
import type { AdminTimelineProvider } from './kernel/contracts'
import adminCss from './admin/panel.css?raw'
import adminClient from './admin/client.js?raw'
import { getStarterModules } from './kernel/module-registry'
import './kernel/module-server-loader'
import { resolveEffectiveRuntimeEnv } from './admin/runtime-env'
import {
  injectPublicSiteConfigIntoHtml,
  resolvePublicSiteConfig,
  setServerPublicConfigReader,
} from './kernel/public-config'
import {
  getWorkerAdminLocale,
  getWorkerPublicSiteConfig,
  getWorkerRequest,
  runWithWorkerRequestContext,
} from './kernel/request-env'
import { injectRuntimeThemeIntoHtml, resolveRuntimeThemeOverrides } from './kernel/runtime-theme'
import { withBaselineSecurityHeaders } from './kernel/security-headers'
import {
  injectViewAsBannerIntoHtml,
  resolveActiveViewAsSession,
  viewAsBannerDto,
  withViewAsGuard,
} from './kernel/view-as-guard'
import { composeWorkerPipeline } from './kernel/worker-pipeline'
import type { D1DatabaseLike } from './kernel/runtime-config'
import { loginAccount, logoutAccount, registerAccount, resolveAccountUser } from './account-auth'
import { listArtworks, migrateArtworks, readArtworkImage } from './account-artworks'
import type { Bucket } from './media/contracts'
import { PRODUCT_PLANS } from './account-entitlements'
import { consumeAccountCredits, ensureAccountTrial, releaseAccountCredits } from './account-entitlements-server'
import { membershipInterestKey, normalizeIdempotencyKey } from './billing/idempotency'
import { createAccountSnapshot } from './billing/account-snapshot'
import { buildCheckoutRequest } from './billing/checkout'
import { checkoutOrderNextAction, createCheckoutOrderIntent, mapCheckoutOrderRow, type CheckoutOrderRow } from './billing/order-intent'
import { applyPaymentEvent } from './billing/payment-state'
import { parseCheckoutWebhook, validateCheckoutWebhookOrder } from './billing/order-webhook'
import { applySubscriptionWebhook, isSubscriptionEvent, normalizeSubscriptionStatus, readBillingSubscription, upsertBillingSubscription } from './billing/subscription-lifecycle'
import { validateWebhookTiming, verifyWebhookSignature } from './billing/webhook'
import { readBillingHistory, renderBillingHistoryCsv } from './billing/billing-history'
import { normalizeStripeCheckoutWebhook, verifyStripeWebhookSignature } from './billing/stripe-webhook'
import { grantAccountEntitlementForOrder, revokeAccountEntitlementForOrder } from './billing/entitlement-grant'
import { createNormalizedCheckoutSession, resolvePaymentProvider, selectConfiguredProvider, type PaymentProviderName, type ProviderCheckoutInput } from './billing/payment-provider'
import { evaluatePaymentReadiness, publicPaymentReadiness } from './billing/payment-readiness'
import { evaluateLaunchReadiness } from './billing/launch-readiness'
import { buildLaunchReport } from './billing/launch-report'
import { parseQualityFeedbackSubmission, persistQualityFeedback } from './billing/quality-feedback-receiver'
import { summarizeStoredQualityFeedback, type StoredQualityFeedbackRow } from './billing/quality-feedback-receiver'

import {
  injectAdminLocaleIntoHtml,
  resolveAdminBootLocale,
  setServerAdminLocaleReader,
} from './admin/ui/boot-locale'

setServerPublicConfigReader(getWorkerPublicSiteConfig)
setServerAdminLocaleReader(getWorkerAdminLocale)
setServerRequestOriginProvider(() => {
  const current = getWorkerRequest()
  return current ? new URL(current.url).origin : undefined
})

interface Env extends AdminEnv, RateLimitEnv, TurnstileEnv {
  ASSETS: { fetch(request: Request): Promise<Response> }
  CF_VERSION_METADATA?: { id: string; tag: string; timestamp: string }
  DEMO_ACCESS_CODE?: string
  SESSION_SECRET?: string
  VERSION_READ_TOKEN?: string
  TEST_PROTECTION?: string
  OFFICIAL_DEMO?: string
  MEDIA_OWNER_MODE?: string
  PUBLIC_AGENT_GUIDE?: string
  SITE_URL?: string
  SITE_TITLE?: string
  BRAND_NAME?: string
  A7S_ENABLED?: string
  A7S_SITE_KEY?: string
  A7S_COOKIELESS?: string
  ACCOUNT_DB?: D1DatabaseLike
  COMMERCE_DB?: D1DatabaseLike
  ARTWORK_BUCKET?: Bucket
  COMMERCE_WEBHOOK_SECRET?: string
  STRIPE_WEBHOOK_SECRET?: string
  LAUNCH_MIGRATIONS_READY?: string
  PAYMENT_PROVIDER?: string
}

const accounts = Object.values(import.meta.glob('./commerce/accounts.ts', { eager: true }))[0] as {
  resolveAccount?: (request: Request, env: unknown) => Promise<{ userId: string; accountId: string; source: string }>
} | undefined
const marketingApi = Object.values(import.meta.glob('./marketing/waitlist-api.ts', { eager: true }))[0] as { handleWaitlist?: (request: Request, env: Env, url: URL) => Promise<Response> } | undefined
const marketingSitemap = Object.values(import.meta.glob('./marketing/sitemap.ts', { eager: true }))[0] as {
  marketingSitemapEntries?: () => SitemapEntry[]
  resolveMarketingSitemapEntries?: (env?: Record<string, unknown>) => Promise<SitemapEntry[]>
} | undefined
const marketingContent = Object.values(import.meta.glob('./marketing/content.ts', { eager: true }))[0] as {
  findBlogPost?: (slug: string) => unknown
  resolveBlogPageSelection?: (
    slug: string,
    env?: Record<string, unknown>,
    options?: { locale?: string; allowDraftPreview?: boolean; request?: Request },
  ) => Promise<{ post: unknown | null; existsPublicly: boolean }>
  loadMergedBlogPosts?: (
    env?: Record<string, unknown>,
    options?: { locale?: string; defaultLocale?: string },
  ) => Promise<Array<{ slug: string; title?: string; summary?: string; lang?: string; status?: string }>>
} | undefined
const commerceAdminMod = Object.values(import.meta.glob('./commerce/admin-operations.ts', { eager: true }))[0] as {
  commerceAdminOperations?: readonly ErasedAdminOperationSpec[]
  registerTimelineProvider?: (provider: AdminTimelineProvider) => () => void
} | undefined
const marketingAdminMod = Object.values(import.meta.glob('./marketing/admin-operations.ts', { eager: true }))[0] as {
  marketingAdminOperations?: readonly ErasedAdminOperationSpec[]
} | undefined
const mediaAdminMod = Object.values(import.meta.glob('./media/admin-jobs.ts', { eager: true }))[0] as {
  mediaAdminOperations?: readonly ErasedAdminOperationSpec[]
  mediaJobsTimelineProvider?: AdminTimelineProvider
} | undefined

if (commerceAdminMod?.registerTimelineProvider && mediaAdminMod?.mediaJobsTimelineProvider) {
  commerceAdminMod.registerTimelineProvider(mediaAdminMod.mediaJobsTimelineProvider)
}

installAdminAgentAuthenticator()

let cachedAdminRegistry: AdminOperationRegistry | null = null

function getAdminRegistry(): AdminOperationRegistry {
  if (!cachedAdminRegistry) {
    cachedAdminRegistry = createAdminOperationRegistry([
      ...(commerceAdminMod?.commerceAdminOperations ?? []),
      ...(marketingAdminMod?.marketingAdminOperations ?? []),
      ...(mediaAdminMod?.mediaAdminOperations ?? []),
    ])
  }
  return cachedAdminRegistry
}

function hasCommerceInstalled(env: Env): boolean {
  return installed('commerce') || Boolean(accounts || commerceAdminMod || env.COMMERCE_DB)
}

function hasAdminSurface(env: Env): boolean {
  return installed('a7s') || hasCommerceInstalled(env) || installed('marketing') || installed('media')
}

function resolveRequestPublicSiteConfig(env: Env, isDemoLocked: boolean) {
  return resolvePublicSiteConfig(env as unknown as Record<string, unknown>, {
    officialDemo: isDemoLocked,
    fallbackTitle: siteSeo.title,
    fallbackSubtitle: siteSeo.description,
  })
}

function listInstalledModuleNames(env: Env): string[] {
  const candidates = ['a7s', 'commerce', 'marketing', 'media', 'sandbox', 'agent-api', 'launch-assistant']
  const names = new Set(candidates.filter(name => installed(name)))
  if (hasCommerceInstalled(env)) names.add('commerce')
  return [...names]
}
const encoder = new TextEncoder()
const cookieName = 'launch_demo'
const sessionTtl = 60 * 60 * 8
const previewFiles = new Set(['MEDIA-LICENSE.txt', ...Object.values(assets).map(asset => asset.file)])
function loopback(url: URL) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
}

function analyticsSettings(url: URL, env: Env) {
  const key = env.A7S_SITE_KEY
  if (!installed('a7s') || env.A7S_ENABLED !== 'true' || !key || !/^s_[a-z0-9_-]{4,80}$/i.test(key) ||
      env.A7S_DOMAIN !== url.hostname || (url.protocol !== 'https:' && !(import.meta.env.DEV && loopback(url)))) return null
  return { siteKey: key, cookieless: env.A7S_COOKIELESS !== 'false' }
}

function ownerPage(env: Env, language: 'zh' | 'en') {
  const zh = language === 'zh'
  const enabled = env.A7S_ENABLED === 'true'
  const title = zh ? 'A7s Analytics 接入管理' : 'A7s Analytics owner settings'
  const status = zh ? (enabled ? '已开启 A7s Analytics 行为记录，请在独立测试域名核对实际事件。' : '尚未开启 A7s Analytics，可以暂时跳过。')
    : (enabled ? 'A7s Analytics collection is enabled. Verify receipt on the isolated hostname.' : 'A7s Analytics is off. You can skip setup for now.')
  const actions = zh ? '默认记录从首页进入后的两步关键动作：打开预制样例记录 demo_sample_ready，素材完整交给浏览器下载记录 asset_download_success。'
    : 'Default events track two key steps after landing: demo_sample_ready when a sample opens, and asset_download_success when a complete asset reaches the browser.'
  const manage = zh ? '预览产品并确认要记录的动作后，在 A7s Builder 目录运行 pnpm growth site 配置已授权域名，或用 --decision disable 关闭。日常可让本机 Agent 读真实数据并草拟改版。'
    : 'After previewing and approving the events, run pnpm growth site from A7s Builder to configure your authorized domain, or pass --decision disable to turn it off. Your local agent can read verified aggregates to draft targeted fixes.'
  return new Response(`<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
    <main><h1>${title}</h1><p>${status}</p><p>${actions}</p><p>${manage}</p><p><a href="/">${zh ? '返回预览' : 'Back to preview'}</a> · <a href="https://a7s.ai/agent.md" rel="noreferrer">${zh ? '接入指南' : 'Setup guide'}</a></p></main></html>`, {
    headers: { ...jsonHeaders, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'" },
  })
}

function access(request: Request, env: Env) {
  if (env.MEDIA_OWNER_MODE === 'true' && env.TEST_PROTECTION !== 'true' && env.OFFICIAL_DEMO !== 'true') return 'local'
  if (env.TEST_PROTECTION !== 'true' && !env.DEMO_ACCESS_CODE && !env.SESSION_SECRET &&
      import.meta.env.DEV && loopback(new URL(request.url))) return 'local'
  if ((env.DEMO_ACCESS_CODE?.length ?? 0) >= 24 &&
      (env.SESSION_SECRET?.length ?? 0) >= 32) return 'code'
  return 'unavailable'
}

async function key(secret: string) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

function decode(value: string) {
  try { return Uint8Array.from(atob(value), char => char.charCodeAt(0)) }
  catch { return new Uint8Array() }
}

async function sign(secret: string, body: string) {
  const signature = await crypto.subtle.sign('HMAC', await key(secret), encoder.encode(body))
  return btoa(String.fromCharCode(...new Uint8Array(signature)))
}

async function verify(secret: string, body: string, signature: string) {
  return crypto.subtle.verify('HMAC', await key(secret), decode(signature), encoder.encode(body))
}

async function signedIn(request: Request, env: Env) {
  const type = access(request, env)
  if (type === 'local') return true
  if (type !== 'code' || !env.SESSION_SECRET) return false
  const cookie = request.headers.get('cookie')?.split(';').map(value => value.trim())
    .find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
  const [expiry, nonce, signature, extra] = cookie?.split('.') ?? []
  if (extra !== undefined || !/^\d{10}$/.test(expiry ?? '') || !/^[0-9a-f-]{36}$/.test(nonce ?? '') ||
      !signature || Number(expiry) <= Date.now() / 1000) return false
  return verify(env.SESSION_SECRET, expiry + '.' + nonce, signature)
}

async function secretMatches(secret: string, proposed: string, expected: string) {
  return verify(secret, proposed, await sign(secret, expected))
}

async function canReadVersion(request: Request, env: Env) {
  if (env.TEST_PROTECTION !== 'true' || await signedIn(request, env)) return true
  const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!token || !env.VERSION_READ_TOKEN || env.VERSION_READ_TOKEN.length < 32 || !env.SESSION_SECRET) return false
  return secretMatches(env.SESSION_SECRET, token, env.VERSION_READ_TOKEN)
}

function publicGuide(env: Env) {
  return installed('agent-api') && env.PUBLIC_AGENT_GUIDE === 'true'
}

function setCookie(value: string, maxAge: number, url: URL) {
  const secure = url.protocol === 'https:' ? '; Secure' : ''
  return { 'Set-Cookie': `${cookieName}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Strict${secure}` }
}

async function api(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname
  if (path === '/api/version' && request.method === 'GET') {
    if (!await canReadVersion(request, env)) return json({ error: 'sign_in_required' }, 401)
    return json({
      starter: starter.version,
      build: starter.source,
      worker: env.CF_VERSION_METADATA?.id ?? null,
      tag: env.CF_VERSION_METADATA?.tag ?? null,
    })
  }
  if (path === '/api/account/me' && request.method === 'GET') {
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    return user ? json({ configured: true, user }) : json({ configured: Boolean(env.ACCOUNT_DB), user: null }, 200)
  }
  if (path === '/api/account/entitlements' && request.method === 'GET') {
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    let entitlement = null
    if (user && env.ACCOUNT_DB) {
      try { entitlement = await ensureAccountTrial(env.ACCOUNT_DB, user.id) } catch { entitlement = null }
    }
    const billingReadiness = evaluatePaymentReadiness(env as unknown as Record<string, unknown>)
    return json({
      configured: Boolean(env.ACCOUNT_DB),
      billingConfigured: Boolean(env.COMMERCE_DB),
      billingReadiness: publicPaymentReadiness(billingReadiness),
      user,
      entitlement,
      plans: PRODUCT_PLANS.filter(plan => plan.id !== 'creator').map(plan => ({
        id: plan.id,
        name: plan.name,
        nameEn: plan.nameEn,
        monthlyCredits: plan.monthlyCredits,
        dailyDeepReads: plan.dailyDeepReads,
        sketchbookLimit: plan.sketchbookLimit,
        priceCents: plan.priceCents,
        recommended: Boolean(plan.recommended),
        features: plan.features,
        featuresEn: plan.featuresEn,
      })),
    })
  }
  if (path === '/api/admin/quality-feedback' && request.method === 'GET') {
    const principal = await resolveAdminPrincipal(request, env, accounts)
    if (!principal) return json({ error: 'forbidden' }, 403)
    if (!env.ACCOUNT_DB) return json({ error: 'quality_feedback_unavailable' }, 503)
    const rawDays = Number(url.searchParams.get('days') ?? '7')
    const days = Number.isInteger(rawDays) ? Math.min(30, Math.max(1, rawDays)) : 7
    const since = Date.now() - days * 24 * 60 * 60 * 1000
    try {
      const result = await env.ACCOUNT_DB.prepare(`SELECT vision, emotion, natural, corrected, repeat_detected, evidence_level, locale
        FROM app_quality_feedback WHERE occurred_at >= ?`).bind(since).all<StoredQualityFeedbackRow>()
      return json({ days, since, report: summarizeStoredQualityFeedback(result.results ?? []) })
    } catch {
      return json({ error: 'quality_feedback_storage_unavailable' }, 503)
    }
  }
  if (path === '/api/reading/quality-feedback' && request.method === 'POST') {
    if (!env.ACCOUNT_DB) return json({ error: 'quality_feedback_unavailable' }, 503)
    const limit = await checkRateLimit(request, 'media_api', env, { scope: 'quality_feedback' })
    if (!limit.allowed) return rateLimitResponse(limit)
    const body = await readJson(request)
    const parsed = parseQualityFeedbackSubmission(body, request.headers.get('Idempotency-Key'))
    if (!parsed.ok) return json({ error: parsed.error }, 400)
    try {
      const result = await persistQualityFeedback(env.ACCOUNT_DB, parsed.value)
      return json({ accepted: result.stored, replayed: result.replayed }, 200, { 'X-Idempotency-Key': result.idempotencyKey })
    } catch {
      return json({ error: 'quality_feedback_storage_unavailable' }, 503)
    }
  }
  if (path === '/api/health/launch' && request.method === 'GET') {
    const billingReadiness = evaluatePaymentReadiness(env as unknown as Record<string, unknown>)
    const readiness = evaluateLaunchReadiness({
      accountDb: Boolean(env.ACCOUNT_DB),
      commerceDb: Boolean(env.COMMERCE_DB),
      webhookSecret: Boolean(env.COMMERCE_WEBHOOK_SECRET || env.STRIPE_WEBHOOK_SECRET),
      siteUrl: Boolean(env.SITE_URL),
      sessionSecret: Boolean(env.SESSION_SECRET),
      artworkBucket: Boolean(env.ARTWORK_BUCKET),
      migrationsReady: env.LAUNCH_MIGRATIONS_READY === 'true',
    })
    const blockers = readiness.checks.filter(check => !check.ready && check.severity === 'blocker').map(check => check.key)
    const warnings = readiness.checks.filter(check => !check.ready && check.severity === 'warning').map(check => check.key)
    return json({ ...readiness, billingReadiness: publicPaymentReadiness(billingReadiness), report: buildLaunchReport({ version: starter.version, ready: readiness.ready, blockers, warnings }), generatedAt: new Date().toISOString() }, readiness.ready ? 200 : 503)
  }
  if (path === '/api/billing/checkout' && request.method === 'POST') {
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    if (!user) return json({ error: 'sign_in_required' }, 401)
    const body = await readJson(request)
    const checkout = buildCheckoutRequest({ accountId: user.id, planId: typeof body?.planId === 'string' ? body.planId : '', cadence: typeof body?.cadence === 'string' ? body.cadence : '', idempotencyKey: request.headers.get('Idempotency-Key') ?? body?.idempotencyKey })
    if (!checkout) return json({ error: 'invalid_checkout_request' }, 400)
    if (!env.COMMERCE_DB) return json({ error: 'billing_not_configured', checkout }, 503, { 'X-Idempotency-Key': checkout.idempotencyKey })
    try {
      const existingRow = await env.COMMERCE_DB.prepare(`SELECT id, account_id, plan_id, cadence, amount_cents, currency, state, provider, provider_ref, provider_session_id, checkout_url, checkout_url_expires_at, provider_error_code, session_created_at, idempotency_key, created_at, updated_at
        FROM app_checkout_orders WHERE account_id = ? AND idempotency_key = ? LIMIT 1`).bind(user.id, checkout.idempotencyKey).first<CheckoutOrderRow>()
      const existing = mapCheckoutOrderRow(existingRow)
      if (existing && (existing.planId !== checkout.planId || existing.cadence !== checkout.cadence || existing.amountCents !== checkout.amountCents)) {
        return json({ error: 'idempotency_conflict' }, 409, { 'X-Idempotency-Key': checkout.idempotencyKey })
      }
      const selectedProvider = existing?.provider && existing.provider !== 'pending' ? existing.provider : selectConfiguredProvider(env as unknown as Record<string, unknown>)
      const order = existing ?? createCheckoutOrderIntent({
        accountId: user.id,
        planId: checkout.planId,
        cadence: checkout.cadence,
        amountCents: checkout.amountCents,
        idempotencyKey: checkout.idempotencyKey,
        provider: selectedProvider,
      })
      if (!existing) {
        await env.COMMERCE_DB.prepare(`INSERT INTO app_checkout_orders
          (id, account_id, plan_id, cadence, amount_cents, currency, state, provider, provider_ref, provider_session_id, checkout_url, checkout_url_expires_at, provider_error_code, session_created_at, idempotency_key, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .bind(order.id, order.accountId, order.planId, order.cadence, order.amountCents, order.currency, order.state, order.provider, order.providerRef, order.providerSessionId, order.checkoutUrl, order.checkoutUrlExpiresAt, order.providerErrorCode, order.sessionCreatedAt, order.idempotencyKey, order.createdAt, order.updatedAt).run()
      }
      const hasReusableSession = order.state === 'created' && order.providerSessionId && order.checkoutUrl && (!order.checkoutUrlExpiresAt || order.checkoutUrlExpiresAt > Date.now())
      let resolvedOrder = order
      let sessionState: 'created' | 'pending' | 'unavailable' = hasReusableSession ? 'created' : 'unavailable'
      let providerErrorCode = order.providerErrorCode
      if (!hasReusableSession && ['created', 'failed', 'canceled'].includes(order.state)) {
        const adapter = resolvePaymentProvider(selectedProvider, env as unknown as Record<string, unknown>)
        const origin = new URL(request.url).origin
        const sessionInput: ProviderCheckoutInput = {
          orderId: order.id,
          accountId: order.accountId,
          planId: order.planId,
          cadence: order.cadence,
          amountCents: order.amountCents,
          currency: order.currency,
          successUrl: `${origin}/?billing=success&order=${encodeURIComponent(order.id)}`,
          cancelUrl: `${origin}/?billing=canceled&order=${encodeURIComponent(order.id)}`,
        }
        const session = await createNormalizedCheckoutSession(adapter, sessionInput)
        sessionState = session.state
        providerErrorCode = session.errorCode ?? null
        const now = Date.now()
        resolvedOrder = { ...order, provider: session.provider, providerSessionId: session.providerSessionId, checkoutUrl: session.checkoutUrl, checkoutUrlExpiresAt: session.expiresAt ?? null, providerErrorCode, sessionCreatedAt: session.state === 'created' ? now : order.sessionCreatedAt, updatedAt: now }
        await env.COMMERCE_DB.prepare(`UPDATE app_checkout_orders SET provider = ?, provider_session_id = ?, checkout_url = ?, checkout_url_expires_at = ?, provider_error_code = ?, session_created_at = ?, updated_at = ? WHERE id = ? AND account_id = ?`)
          .bind(resolvedOrder.provider, resolvedOrder.providerSessionId, resolvedOrder.checkoutUrl, resolvedOrder.checkoutUrlExpiresAt, resolvedOrder.providerErrorCode, resolvedOrder.sessionCreatedAt, resolvedOrder.updatedAt, order.id, user.id).run()
      }
      const billingReadiness = evaluatePaymentReadiness({
        ...(env as unknown as Record<string, unknown>),
        selectedProvider: selectedProvider as PaymentProviderName,
        commerceConfigured: true,
        adapterAvailable: sessionState === 'created',
      })
      const responseCheckout = { ...resolvedOrder, nextAction: checkoutOrderNextAction(resolvedOrder), providerReady: sessionState === 'created', checkoutSessionState: sessionState, checkoutUrl: resolvedOrder.checkoutUrl, billingReadiness: publicPaymentReadiness(billingReadiness) }
      if (sessionState !== 'created' && ['created', 'failed', 'canceled'].includes(resolvedOrder.state)) {
        return json({ error: 'provider_unavailable', providerErrorCode, checkout: responseCheckout, replayed: Boolean(existing) }, 503, { 'X-Idempotency-Key': checkout.idempotencyKey })
      }
      return json({ checkout: responseCheckout, replayed: Boolean(existing) }, existing ? 200 : 201, { 'X-Idempotency-Key': checkout.idempotencyKey })
    } catch {
      return json({ error: 'checkout_storage_unavailable' }, 503, { 'X-Idempotency-Key': checkout.idempotencyKey })
    }
  }
  if (path === '/api/billing/webhook' && request.method === 'POST') {
    const stripeSignature = request.headers.get('Stripe-Signature')
    const commerceSignature = request.headers.get('X-Commerce-Signature') ?? request.headers.get('X-Webhook-Signature')
    const webhookSecret = stripeSignature ? env.STRIPE_WEBHOOK_SECRET : env.COMMERCE_WEBHOOK_SECRET
    if (!env.COMMERCE_DB || !webhookSecret) return json({ error: 'billing_webhook_not_configured' }, 503)
    const rawBody = await request.text()
    if (rawBody.length > 256_000) return json({ error: 'webhook_payload_too_large' }, 413)
    if (stripeSignature) {
      const verification = await verifyStripeWebhookSignature(rawBody, stripeSignature, env.STRIPE_WEBHOOK_SECRET)
      if (!verification.ok) return json({ error: 'invalid_stripe_webhook_signature' }, 401)
    } else if (!await verifyWebhookSignature(rawBody, commerceSignature, env.COMMERCE_WEBHOOK_SECRET)) {
      return json({ error: 'invalid_webhook_signature' }, 401)
    }
    let parsedBody: unknown
    try { parsedBody = JSON.parse(rawBody) } catch { return json({ error: 'invalid_webhook_json' }, 400) }
    const stripeEnvelope = stripeSignature ? normalizeStripeCheckoutWebhook(parsedBody) : null
    if (stripeSignature && !stripeEnvelope) return json({ error: 'invalid_stripe_webhook_event' }, 400)
    const event = parseCheckoutWebhook(stripeEnvelope ?? parsedBody)
    if (!event) return json({ error: 'invalid_webhook_event' }, 400)
    if (!validateWebhookTiming(event.occurredAt)) return json({ error: 'webhook_timestamp_in_future' }, 400)
    const seen = await env.COMMERCE_DB.prepare('SELECT event_id FROM app_billing_events WHERE event_id = ? LIMIT 1').bind(event.eventId).first<{ event_id?: string }>()
    if (seen) return json({ accepted: true, replayed: true, eventId: event.eventId })
    if (isSubscriptionEvent(event.eventType)) {
      if (!event.subscriptionId) return json({ error: 'subscription_id_required' }, 400)
      try {
        const result = await applySubscriptionWebhook({ commerceDb: env.COMMERCE_DB, accountDb: env.ACCOUNT_DB, event })
        const receivedAt = Date.now()
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawBody))
        let payloadHash = ''
        for (const byte of new Uint8Array(digest)) payloadHash += byte.toString(16).padStart(2, '0')
        await env.COMMERCE_DB.prepare(`INSERT OR IGNORE INTO app_billing_events (event_id, payment_id, kind, occurred_at, received_at, payload_hash)
          VALUES (?, ?, ?, ?, ?, ?)`).bind(event.eventId, result.subscription?.id ?? event.subscriptionId, event.eventType, event.occurredAt, receivedAt, payloadHash).run()
        return json({ accepted: true, replayed: result.replayed, eventId: event.eventId, subscriptionId: event.subscriptionId, state: result.subscription?.status ?? null, cycleGranted: result.cycleGranted, revoked: result.revoked, reason: result.reason ?? null })
      } catch (error) {
        const code = error instanceof Error ? error.message : ''
        if (code === 'account_unavailable_for_cycle_grant' || code === 'account_unavailable_for_subscription_revoke') return json({ error: code }, 503)
        if (code === 'subscription_identity_missing' || code === 'subscription_id_required' || code === 'invoice_id_required') return json({ error: code }, 400)
        return json({ error: 'subscription_webhook_pending' }, 503)
      }
    }
    const row = await env.COMMERCE_DB.prepare(`SELECT id, account_id, plan_id, cadence, amount_cents, currency, state, provider, provider_ref, provider_session_id, checkout_url, checkout_url_expires_at, provider_error_code, session_created_at, idempotency_key, created_at, updated_at
      FROM app_checkout_orders WHERE id = ? OR (? IS NOT NULL AND provider_ref = ?) LIMIT 1`).bind(event.orderId, event.providerRef, event.providerRef).first<CheckoutOrderRow>()
    const order = mapCheckoutOrderRow(row)
    if (!order) return json({ error: 'order_not_found' }, 404)
    if (stripeSignature && order.provider !== 'stripe') return json({ error: 'webhook_provider_mismatch' }, 409)
    const validation = validateCheckoutWebhookOrder(event, order)
    if (!validation.ok) return json({ error: 'webhook_order_mismatch', reason: validation.reason }, 409)
    if (stripeEnvelope?.payload.partialRefund === true) {
      const receivedAt = Date.now()
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawBody))
      let payloadHash = ''
      for (const byte of new Uint8Array(digest)) payloadHash += byte.toString(16).padStart(2, '0')
      await env.COMMERCE_DB.prepare(`INSERT OR IGNORE INTO app_billing_events (event_id, payment_id, kind, occurred_at, received_at, payload_hash)
        VALUES (?, ?, ?, ?, ?, ?)`).bind(event.eventId, order.id, event.eventType, event.occurredAt, receivedAt, payloadHash).run()
      return json({ accepted: true, replayed: false, eventId: event.eventId, orderId: order.id, state: order.state, applied: false, reason: 'partial_refund_recorded' })
    }
    const payment = {
      id: order.id,
      accountId: order.accountId,
      state: order.state,
      amountCents: order.amountCents,
      currency: order.currency,
      provider: order.provider,
      providerRef: order.providerRef,
      occurredAt: order.updatedAt,
      updatedAt: order.updatedAt,
    }
    const transition = applyPaymentEvent(payment, { id: event.eventId, paymentId: order.id, kind: event.eventType, occurredAt: event.occurredAt, providerRef: event.providerRef }, Date.now())
    const receivedAt = Date.now()
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawBody))
    let payloadHash = ''
    for (const byte of new Uint8Array(digest)) payloadHash += byte.toString(16).padStart(2, '0')
    if (transition.applied) {
      await env.COMMERCE_DB.prepare(`UPDATE app_checkout_orders SET state = ?, provider_ref = ?, updated_at = ? WHERE id = ?`)
        .bind(transition.record.state, transition.record.providerRef, transition.record.updatedAt, order.id).run()
    }
    const shouldGrant = event.eventType === 'payment_succeeded' && (transition.applied ? transition.record.state === 'paid' : order.state === 'paid' && transition.reason === 'invalid_transition')
    if (shouldGrant) {
      if (!env.ACCOUNT_DB) return json({ error: 'account_unavailable_for_grant' }, 503)
      try {
        await grantAccountEntitlementForOrder(env.ACCOUNT_DB, { userId: order.accountId, orderId: order.id, planId: order.planId, cadence: order.cadence, now: event.occurredAt })
        if (event.subscriptionId) {
          await upsertBillingSubscription(env.COMMERCE_DB, {
            provider: event.provider,
            providerSubscriptionId: event.subscriptionId,
            providerCustomerId: event.providerCustomerId,
            accountId: order.accountId,
            orderId: order.id,
            planId: order.planId,
            cadence: order.cadence,
            status: normalizeSubscriptionStatus(event.subscriptionStatus ?? 'active', event.cancelAtPeriodEnd ?? false, event.periodEnd, event.occurredAt),
            currentPeriodStart: event.periodStart,
            currentPeriodEnd: event.periodEnd,
            cancelAtPeriodEnd: event.cancelAtPeriodEnd ?? false,
            canceledAt: event.canceledAt,
            defaultPaymentMethodStatus: event.defaultPaymentMethodStatus,
            now: event.occurredAt,
          })
        }
      } catch {
        return json({ error: 'entitlement_grant_pending', orderId: order.id }, 503)
      }
    }
    const shouldRevoke = event.eventType === 'payment_refunded' && (transition.applied ? transition.record.state === 'refunded' : order.state === 'refunded' && transition.reason === 'invalid_transition')
    if (shouldRevoke) {
      if (!env.ACCOUNT_DB) return json({ error: 'account_unavailable_for_refund' }, 503)
      try {
        await revokeAccountEntitlementForOrder(env.ACCOUNT_DB, { userId: order.accountId, orderId: order.id, now: event.occurredAt })
      } catch {
        return json({ error: 'entitlement_revoke_pending', orderId: order.id }, 503)
      }
    }
    await env.COMMERCE_DB.prepare(`INSERT OR IGNORE INTO app_billing_events (event_id, payment_id, kind, occurred_at, received_at, payload_hash)
      VALUES (?, ?, ?, ?, ?, ?)`).bind(event.eventId, order.id, event.eventType, event.occurredAt, receivedAt, payloadHash).run()
    return json({ accepted: true, replayed: false, eventId: event.eventId, orderId: order.id, state: transition.record.state, applied: transition.applied, reason: transition.reason ?? null })
  }
  if ((path === '/api/account/subscription/cancel' || path === '/api/account/subscription/resume') && request.method === 'POST') {
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    if (!user || !env.COMMERCE_DB) return json({ error: 'sign_in_required' }, 401)
    const current = await readBillingSubscription(env.COMMERCE_DB, user.id)
    if (!current) return json({ error: 'subscription_not_found' }, 404)
    if (current.provider !== 'stripe') return json({ error: 'subscription_provider_unavailable' }, 503)
    const cancelAtPeriodEnd = path.endsWith('/cancel')
    const adapter = resolvePaymentProvider(current.provider, env as unknown as Record<string, unknown>)
    if (!adapter.setSubscriptionCancelAtPeriodEnd) return json({ error: 'subscription_management_unavailable' }, 503)
    const mutation = await adapter.setSubscriptionCancelAtPeriodEnd(current.providerSubscriptionId, cancelAtPeriodEnd)
    if (mutation.state !== 'updated' || mutation.cancelAtPeriodEnd === null) return json({ error: 'subscription_provider_update_failed', providerErrorCode: mutation.errorCode ?? null }, 503)
    try {
      const subscription = await upsertBillingSubscription(env.COMMERCE_DB, {
        provider: current.provider,
        providerSubscriptionId: current.providerSubscriptionId,
        providerCustomerId: current.providerCustomerId,
        accountId: current.accountId,
        orderId: current.orderId,
        planId: current.planId,
        cadence: current.cadence,
        status: normalizeSubscriptionStatus(mutation.status ?? current.status, mutation.cancelAtPeriodEnd, mutation.currentPeriodEnd ?? current.currentPeriodEnd),
        currentPeriodStart: mutation.currentPeriodStart ?? current.currentPeriodStart,
        currentPeriodEnd: mutation.currentPeriodEnd ?? current.currentPeriodEnd,
        cancelAtPeriodEnd: mutation.cancelAtPeriodEnd,
        canceledAt: current.canceledAt,
        defaultPaymentMethodStatus: current.defaultPaymentMethodStatus,
        lastInvoiceId: current.lastInvoiceId,
      })
      return json({ updated: true, subscription })
    } catch {
      return json({ error: 'subscription_state_sync_pending' }, 503)
    }
  }
  if (path === '/api/account/billing-history/export' && request.method === 'GET') {
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    if (!user || !env.COMMERCE_DB) return json({ error: 'sign_in_required' }, 401)
    const locale = new URL(request.url).searchParams.get('locale') === 'en' ? 'en' : 'zh'
    const history = await readBillingHistory(env.COMMERCE_DB, user.id, 30)
    return new Response(renderBillingHistoryCsv(history, locale), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="tugele-billing-history.csv"',
        'Cache-Control': 'private, no-store',
      },
    })
  }
  if (path === '/api/account/billing-history' && request.method === 'GET') {
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    if (!user || !env.COMMERCE_DB) return json({ error: 'sign_in_required' }, 401)
    const rawLimit = Number(new URL(request.url).searchParams.get('limit') ?? '12')
    const history = await readBillingHistory(env.COMMERCE_DB, user.id, Number.isFinite(rawLimit) ? rawLimit : 12)
    return json({ configured: true, history })
  }
  if (path === '/api/account/overview' && request.method === 'GET') {
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    let entitlement = null
    if (user && env.ACCOUNT_DB) {
      try { entitlement = await ensureAccountTrial(env.ACCOUNT_DB, user.id) } catch { entitlement = null }
    }
    let latestOrder = null
    if (user && env.COMMERCE_DB) {
      try {
        const row = await env.COMMERCE_DB.prepare(`SELECT id, account_id, plan_id, cadence, amount_cents, currency, state, provider, provider_ref, provider_session_id, checkout_url, checkout_url_expires_at, provider_error_code, session_created_at, idempotency_key, created_at, updated_at
          FROM app_checkout_orders WHERE account_id = ? ORDER BY updated_at DESC LIMIT 1`).bind(user.id).first<CheckoutOrderRow>()
        const order = mapCheckoutOrderRow(row)
        latestOrder = order ? { ...order, nextAction: checkoutOrderNextAction(order), providerReady: Boolean(order.providerSessionId && order.checkoutUrl && (!order.checkoutUrlExpiresAt || order.checkoutUrlExpiresAt > Date.now())), checkoutSessionState: order.providerSessionId && order.checkoutUrl ? 'created' : 'unavailable' } : null
      } catch {
        latestOrder = null
      }
    }
    const billingReadiness = evaluatePaymentReadiness(env as unknown as Record<string, unknown>)
    let billingSubscription = null
    if (user && env.COMMERCE_DB) {
      try { billingSubscription = await readBillingSubscription(env.COMMERCE_DB, user.id) } catch { billingSubscription = null }
    }
    return json({
      configured: Boolean(env.ACCOUNT_DB),
      billingConfigured: Boolean(env.COMMERCE_DB),
      billingReadiness: publicPaymentReadiness(billingReadiness),
      user,
      entitlement,
      latestOrder,
      billingSubscription,
      snapshot: createAccountSnapshot({
        signedIn: Boolean(user),
        planId: entitlement?.planId,
        credits: entitlement?.credits,
        consumedCredits: entitlement?.consumedCredits,
        trialActive: Boolean(entitlement?.trialEndsAt && entitlement.trialEndsAt > Date.now() && entitlement.planId === 'free'),
      }),
    })
  }
  if (path === '/api/account/membership-interest' && request.method === 'GET') {
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    if (!user || !env.ACCOUNT_DB) return json({ configured: Boolean(env.ACCOUNT_DB), interest: null }, 200)
    const interest = await env.ACCOUNT_DB.prepare('SELECT plan_id, cadence, created_at, updated_at FROM app_membership_interest WHERE user_id = ?').bind(user.id).first()
    return json({ configured: true, interest })
  }
  if (path === '/api/account/membership-interest' && request.method === 'POST') {
    if (!env.ACCOUNT_DB) return json({ error: 'account_unavailable' }, 503)
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    if (!user) return json({ error: 'sign_in_required' }, 401)
    const body = await readJson(request)
    const planId = typeof body?.planId === 'string' ? body.planId.trim() : ''
    const cadence = body?.cadence === 'annual' ? 'annual' : 'monthly'
    if (!['gentle', 'deep', 'creator'].includes(planId)) return json({ error: 'invalid_plan' }, 400)
    const now = new Date().toISOString()
    const idempotencyKey = normalizeIdempotencyKey(request.headers.get('Idempotency-Key') ?? body?.requestId, membershipInterestKey(user.id, planId, cadence))
    await env.ACCOUNT_DB.prepare(`INSERT INTO app_membership_interest (user_id, plan_id, cadence, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET plan_id = excluded.plan_id, cadence = excluded.cadence, updated_at = excluded.updated_at`)
      .bind(user.id, planId, cadence, now, now).run()
    return json({ saved: true, planId, cadence, idempotencyKey }, 200, { 'X-Idempotency-Key': idempotencyKey })
  }
  if (path === '/api/account/entitlements/trial' && request.method === 'POST') {
    if (!env.ACCOUNT_DB) return json({ error: 'account_unavailable' }, 503)
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    if (!user) return json({ error: 'sign_in_required' }, 401)
    try {
      const entitlement = await ensureAccountTrial(env.ACCOUNT_DB, user.id)
      return entitlement ? json({ entitlement }) : json({ error: 'entitlement_unavailable' }, 503)
    } catch {
      return json({ error: 'entitlement_storage_unavailable' }, 503)
    }
  }
  if (path === '/api/account/credits/consume' && request.method === 'POST') {
    if (!env.ACCOUNT_DB) return json({ error: 'account_unavailable' }, 503)
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    if (!user) return json({ error: 'sign_in_required' }, 401)
    const body = await readJson(request)
    const units = Number(body?.units)
    const idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim() : ''
    if (!Number.isInteger(units) || units < 1 || units > 20 || !idempotencyKey || idempotencyKey.length > 160) return json({ error: 'invalid_request' }, 400)
    try {
      const result = await consumeAccountCredits(env.ACCOUNT_DB, user.id, units, idempotencyKey)
      if (result.insufficient) return json({ error: 'insufficient_credits', entitlement: result.entitlement }, 402)
      return json({ entitlement: result.entitlement, replayed: result.replayed })
    } catch {
      return json({ error: 'entitlement_storage_unavailable' }, 503)
    }
  }
  if (path === '/api/account/credits/release' && request.method === 'POST') {
    if (!env.ACCOUNT_DB) return json({ error: 'account_unavailable' }, 503)
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    if (!user) return json({ error: 'sign_in_required' }, 401)
    const body = await readJson(request)
    const units = Number(body?.units)
    const idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim() : ''
    if (!Number.isInteger(units) || units < 1 || units > 20 || !idempotencyKey || idempotencyKey.length > 150) return json({ error: 'invalid_request' }, 400)
    try {
      const result = await releaseAccountCredits(env.ACCOUNT_DB, user.id, units, idempotencyKey)
      return json({ entitlement: result.entitlement, released: result.released, replayed: result.replayed }, 200, { 'X-Idempotency-Key': `${idempotencyKey}:release` })
    } catch {
      return json({ error: 'entitlement_storage_unavailable' }, 503)
    }
  }
  if (path === '/api/account/register' && request.method === 'POST') {
    if (!env.ACCOUNT_DB) return json({ error: 'account_unavailable' }, 503)
    const limit = await checkRateLimit(request, 'session', env)
    if (!limit.allowed) return rateLimitResponse(limit)
    const result = await registerAccount(env.ACCOUNT_DB, request, url)
    if (!result.ok) return json({ error: result.error }, result.error === 'email_taken' ? 409 : 400)
    return json({ user: result.user }, 201, { 'Set-Cookie': result.cookie })
  }
  if (path === '/api/account/login' && request.method === 'POST') {
    if (!env.ACCOUNT_DB) return json({ error: 'account_unavailable' }, 503)
    const limit = await checkRateLimit(request, 'session', env)
    if (!limit.allowed) return rateLimitResponse(limit)
    const result = await loginAccount(env.ACCOUNT_DB, request, url)
    if (!result.ok) return json({ error: result.error }, result.error === 'invalid_credentials' ? 401 : 400)
    return json({ user: result.user }, 200, { 'Set-Cookie': result.cookie })
  }
  if (path === '/api/account/logout' && request.method === 'POST') {
    const result = await logoutAccount(env.ACCOUNT_DB, request, url)
    return json({ signedIn: false }, 200, { 'Set-Cookie': result.cookie })
  }
  if (path === '/api/account/artworks' && request.method === 'GET') {
    if (!env.ACCOUNT_DB || !env.ARTWORK_BUCKET) return json({ error: 'artwork_storage_unavailable' }, 503)
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    if (!user) return json({ error: 'sign_in_required' }, 401)
    return json({ artworks: await listArtworks(env.ACCOUNT_DB, user.id, url.origin) })
  }
  if (path === '/api/account/artworks/migrate' && request.method === 'POST') {
    if (!env.ACCOUNT_DB || !env.ARTWORK_BUCKET) return json({ error: 'artwork_storage_unavailable' }, 503)
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    if (!user) return json({ error: 'sign_in_required' }, 401)
    const limit = await checkRateLimit(request, 'session', env)
    if (!limit.allowed) return rateLimitResponse(limit)
    const bounded = await withRequestBodyLimit(request, 64 * 1024 * 1024, async bodyRequest => {
      const body = await bodyRequest.json().catch(() => null) as { cards?: unknown } | null
      const result = await migrateArtworks(env.ACCOUNT_DB!, env.ARTWORK_BUCKET!, user.id, body?.cards as unknown[])
      if (!result.ok) return json({ error: result.error }, 400)
      return json(result)
    })
    return bounded instanceof Response ? bounded : json({ error: 'migration_failed' }, 500)
  }
  const artworkImage = path.match(/^\/api\/account\/artworks\/([^/]+)\/image\/(first|last)$/)
  if (artworkImage && request.method === 'GET') {
    if (!env.ACCOUNT_DB || !env.ARTWORK_BUCKET) return json({ error: 'artwork_storage_unavailable' }, 503)
    const user = await resolveAccountUser(request, env.ACCOUNT_DB)
    if (!user) return json({ error: 'sign_in_required' }, 401)
    const artworkId = decodeURIComponent(artworkImage[1]!)
    const image = await readArtworkImage(env.ACCOUNT_DB, env.ARTWORK_BUCKET, user.id, artworkId, artworkImage[2] as 'first' | 'last')
    if (!image) return json({ error: 'artwork_not_found' }, 404)
    return new Response(image.object.body, { headers: { 'Content-Type': image.contentType, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' } })
  }
  if (path === '/api/config' && request.method === 'GET') {
    const turnstileSiteKey = turnstilePublicSiteKey(env)
    const adminAvailable = !officialDemo && hasAdminSurface(env)
    const principal = adminAvailable ? await resolveAdminPrincipal(request, env, accounts) : null
    const site = await resolveRequestPublicSiteConfig(env, officialDemo || env.OFFICIAL_DEMO === 'true')
    return json({
      ...(principal && principal.kind !== 'admin_agent' ? { canAdmin: true } : {}),
      ...(adminAvailable && env.A7S_ADMIN_AUTH === 'access' ? { adminSignIn: true } : {}),
      ...(turnstileSiteKey ? { turnstileSiteKey } : {}),
      mode: 'demo', access: access(request, env), signedIn: await signedIn(request, env),
      protected: env.TEST_PROTECTION === 'true', ownerSetup: import.meta.env.DEV && loopback(url),
      agentGuidePublic: publicGuide(env), analytics: analyticsSettings(url, env),
      site,
    })
  }
  if (request.method === 'POST' && request.headers.get('origin') && request.headers.get('origin') !== url.origin) {
    return json({ error: 'forbidden' }, 403)
  }
  if (path === '/api/session' && request.method === 'DELETE') {
    if (request.headers.get('origin') !== url.origin) return json({ error: 'forbidden' }, 403)
    return json({ signedIn: false }, 200, setCookie('', 0, url))
  }
  if (path === '/api/session' && request.method === 'POST') {
    if (access(request, env) !== 'code' || !env.DEMO_ACCESS_CODE || !env.SESSION_SECRET) {
      return json({ error: 'access_unavailable' }, 503)
    }
    const limit = await checkRateLimit(request, 'session', env)
    if (!limit.allowed) return rateLimitResponse(limit)
    const body = await readJson(request)
    if (typeof body?.code !== 'string' || !await secretMatches(env.SESSION_SECRET, body.code, env.DEMO_ACCESS_CODE)) {
      return json({ error: 'invalid_code' }, 401)
    }
    const session = `${Math.floor(Date.now() / 1000) + sessionTtl}.${crypto.randomUUID()}`
    return json({ signedIn: true }, 200, setCookie(`${session}.${await sign(env.SESSION_SECRET, session)}`, sessionTtl, url))
  }
  if (path === '/api/generate' && request.method === 'POST') {
    if (env.TEST_PROTECTION === 'true' && !await signedIn(request, env)) return json({ error: 'sign_in_required' }, 401)
    const body = await readJson(request)
    if (typeof body?.intro !== 'string' || !body.intro.trim() || body.intro.length > 500 ||
        typeof body.kind !== 'string' || !modes.includes(body.kind as StudioMode) || !installed(body.kind)) {
      return json({ error: 'invalid_request' }, 400)
    }
    return json(generateDemo({ kind: body.kind as StudioMode, intro: body.intro }))
  }
  const asset = path.startsWith('/api/assets/') ? path.slice('/api/assets/'.length) : null
  if (asset && request.method === 'GET' && Object.hasOwn(assets, asset)) {
    if (env.TEST_PROTECTION === 'true' && !await signedIn(request, env)) return json({ error: 'sign_in_required' }, 401)
    if (!modes.some(kind => installed(kind) && resultAssets[kind].includes(asset as Asset))) {
      return json({ error: 'asset_missing' }, 404)
    }
    const file = assets[asset as Asset]
    const media = await env.ASSETS.fetch(new Request(new URL('/sample/' + file.file, url)))
    if (!media.ok || !media.body) return json({ error: 'asset_missing' }, 404)
    const headers = new Headers(jsonHeaders)
    headers.set('Content-Type', file.type)
    headers.set('Content-Disposition', `attachment; filename="${file.file}"`)
    const length = media.headers.get('content-length')
    if (length) headers.set('Content-Length', length)
    return new Response(media.body, { headers })
  }
  return json({ error: 'not_found' }, 404)
}

async function mcp(request: Request, env: Env, url: URL) {
  if (!installed('agent-api')) return json({ error: 'not_found' }, 404)
  const origin = request.headers.get('Origin')
  if (origin && origin !== url.origin) return json({ error: 'forbidden' }, 403)
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { Allow: 'POST' })
  const limit = await checkRateLimit(request, 'mcp', env)
  if (!limit.allowed) return rateLimitResponse(limit)
  if (!await signedIn(request, env)) return json({ error: 'sign_in_required' }, 401)
  return mcpResponse(await readJson(request), request.headers.get('MCP-Protocol-Version'), installed('launch-assistant'))
}

const baseWorker = {
  async fetch(request: Request, env: Env, ctx?: unknown) {
    const url = new URL(request.url)
    const reqEnv = await resolveEffectiveRuntimeEnv(env)
    const waitUntil =
      ctx && typeof ctx === 'object' && 'waitUntil' in ctx && typeof (ctx as { waitUntil?: unknown }).waitUntil === 'function'
        ? (promise: Promise<unknown>) => (ctx as { waitUntil: (p: Promise<unknown>) => void }).waitUntil(promise)
        : undefined
    if (request.method === 'GET' || request.method === 'HEAD') {
      const location = localeRedirect(url)
      if (location) return new Response(null, { status: 301, headers: { Location: location } })
    }
    if (url.pathname === '/analytics-preview') {
      if (!installed('a7s')) return new Response(null, { status: 404, headers: jsonHeaders })
      if (request.method !== 'GET') return new Response(null, { status: 405, headers: jsonHeaders })
      return panel(url, await signedIn(request, reqEnv) ? 'preview' : 'denied', adminCss, adminClient,
        false, !officialDemo && reqEnv.A7S_ADMIN_AUTH === 'access')
    }
    if (isOwnerControlPlanePath(url.pathname)) {
      if (officialDemo || reqEnv.OFFICIAL_DEMO === 'true') return json({ error: 'forbidden', status: 'denied' }, 403)
      return handleOwnerControlPlaneRequest({
        request,
        env: reqEnv as unknown as Record<string, unknown> & AdminEnv & RateLimitEnv,
        registry: getAdminRegistry(),
        accounts,
        waitUntil,
      })
    }
    if (url.pathname.startsWith('/api/admin/')) {
      if (url.pathname === '/api/admin/analytics' && !installed('a7s')) {
        return new Response(null, { status: 404, headers: jsonHeaders })
      }
      if (officialDemo || reqEnv.OFFICIAL_DEMO === 'true') return json({ error: 'forbidden', status: 'denied' }, 403)
      return handleAdminApiRequest({
        request,
        env: reqEnv as unknown as Record<string, unknown> & AdminEnv & RateLimitEnv,
        registry: getAdminRegistry(),
        accounts,
        installedModules: listInstalledModuleNames(reqEnv),
        waitUntil,
      })
    }
    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) {
      if (!hasAdminSurface(reqEnv)) {
        return new Response(null, { status: 404, headers: jsonHeaders })
      }
      if (officialDemo || reqEnv.OFFICIAL_DEMO === 'true') {
        return new Response(null, { status: 403, headers: ADMIN_PRIVATE_HEADERS })
      }
      if (!['GET', 'HEAD'].includes(request.method)) {
        return new Response(null, { status: 405, headers: { ...ADMIN_PRIVATE_HEADERS, Allow: 'GET, HEAD' } })
      }
      const principal = await resolveAdminPrincipal(request, reqEnv, accounts)
      if (!principal) {
        return panel(url, 'denied', adminCss, '', reqEnv.A7S_ADMIN_AUTH === 'account')
      }
      if (principal.kind === 'admin_agent') {
        return Response.json({ error: 'forbidden' }, { status: 403, headers: ADMIN_PRIVATE_HEADERS })
      }
      if (typeof handler?.fetch === 'function') {
        const publicSiteConfig = await resolveRequestPublicSiteConfig(reqEnv, false)
        const adminLocale = resolveAdminBootLocale({
          pathname: url.pathname,
          search: url.search,
          cookieHeader: request.headers.get('cookie'),
          acceptLanguage: request.headers.get('accept-language'),
          defaultLocale: typeof (reqEnv as unknown as Record<string, unknown>).DEFAULT_LOCALE === 'string' ? String((reqEnv as unknown as Record<string, unknown>).DEFAULT_LOCALE) : null,
        })
        const adminViewAsSession = await resolveActiveViewAsSession(request, reqEnv).then(r => r.session, () => null)
        const adminViewAsBanner = adminViewAsSession ? viewAsBannerDto(adminViewAsSession) : null
        const ssrResponse = await runWithWorkerRequestContext(
          request,
          reqEnv as unknown as Record<string, unknown>,
          () => handler.fetch(request),
          { publicSiteConfig, adminLocale, viewAs: adminViewAsBanner },
        )
        const headers = new Headers(ssrResponse.headers)
        for (const [k, v] of Object.entries(ADMIN_PRIVATE_HEADERS)) {
          headers.set(k, v)
        }
        const ssrContentType = ssrResponse.headers.get('content-type') ?? ''
        if (request.method === 'GET' && ssrContentType.includes('text/html')) {
          const overrides = await resolveRuntimeThemeOverrides(reqEnv as unknown as Record<string, unknown>, {
            officialDemo: false,
          })
          let html = await ssrResponse.text()
          if (overrides.preset || overrides.mode) {
            html = injectRuntimeThemeIntoHtml(html, overrides, siteTheme, false)
          }
          html = injectPublicSiteConfigIntoHtml(html, publicSiteConfig)
          html = injectAdminLocaleIntoHtml(html, adminLocale)
          html = injectViewAsBannerIntoHtml(html, adminViewAsBanner)
          headers.delete('content-length')
          return new Response(html, {
            status: ssrResponse.status,
            statusText: ssrResponse.statusText,
            headers,
          })
        }
        return new Response(request.method === 'HEAD' ? null : ssrResponse.body, {
          status: ssrResponse.status,
          statusText: ssrResponse.statusText,
          headers,
        })
      }
      // Fallback when SSR handler is stubbed in lightweight Worker unit tests.
      const directory = !!accounts && !!reqEnv.COMMERCE_DB && reqEnv.DEMO_MODE === 'false' && reqEnv.MEDIA_OWNER_MODE !== 'true' &&
        reqEnv.TEST_PROTECTION !== 'true' && reqEnv.COMMERCE_LOCAL_PREVIEW !== 'true'
      return panel(url, 'owner', adminCss, adminClient, reqEnv.A7S_ADMIN_AUTH === 'account', false, directory)
    }
    if (url.pathname === '/api/events/track' && request.method === 'POST') {
      if (request.headers.get('origin') !== url.origin) return json({ error: 'forbidden' }, 403)
      const ipLimit = await checkRateLimit(request, 'media_api', reqEnv)
      if (!ipLimit.allowed) return rateLimitResponse(ipLimit)
      const db = (reqEnv.COMMERCE_DB ?? null) as AdminDatabase | null
      if (!db || !accounts?.resolveAccount) return json({ ok: false, skipped: true }, 202)
      try {
        const acc = await accounts.resolveAccount(request, reqEnv)
        if (acc.source !== 'session') return json({ error: 'forbidden' }, 403)
        const userLimit = await checkRateLimit(request, 'media_api', reqEnv, { scope: `events:${acc.userId}` })
        if (!userLimit.allowed) return rateLimitResponse(userLimit)
        const body = (await readJson(request)) ?? {}
        const result = await recordClientEvent(db, {
          userId: acc.userId,
          accountId: acc.accountId,
          eventName: typeof body.event === 'string' ? body.event : '',
          detail: typeof body.props === 'object' && body.props !== null ? body.props : undefined,
        })
        return json(result, result.ok ? 200 : 400)
      } catch {
        return json({ error: 'sign_in_required' }, 401)
      }
    }
    if (url.pathname === '/api/marketing/waitlist' && marketingApi?.handleWaitlist) {
      return marketingApi.handleWaitlist(request, reqEnv, url)
    }
    if (url.pathname.startsWith('/api/')) return api(request, reqEnv, url)
    if (url.pathname === '/robots.txt' && ['GET', 'HEAD'].includes(request.method)) {
      const origin = resolvePublicOrigin({
        siteUrl: reqEnv.SITE_URL || siteSeo.siteUrl,
        analyticsDomain: reqEnv.A7S_DOMAIN,
        requestOrigin: url.origin,
      })
      const body = renderRobotsTxt(origin, {
        officialDemo: officialDemo || reqEnv.OFFICIAL_DEMO === 'true',
        testProtection: reqEnv.TEST_PROTECTION === 'true',
      })
      return new Response(request.method === 'HEAD' ? null : body, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }
    if (url.pathname === '/sitemap.xml' && ['GET', 'HEAD'].includes(request.method)) {
      const flags = {
        officialDemo: officialDemo || reqEnv.OFFICIAL_DEMO === 'true',
        testProtection: reqEnv.TEST_PROTECTION === 'true',
      }
      if (shouldNoIndex(flags)) {
        return new Response(null, { status: 404, headers: jsonHeaders })
      }
      const origin = resolvePublicOrigin({
        siteUrl: reqEnv.SITE_URL || siteSeo.siteUrl,
        analyticsDomain: reqEnv.A7S_DOMAIN,
        requestOrigin: url.origin,
      })
      const marketingEntries = marketingSitemap?.resolveMarketingSitemapEntries
        ? await marketingSitemap.resolveMarketingSitemapEntries(reqEnv as unknown as Record<string, unknown>)
        : (marketingSitemap?.marketingSitemapEntries?.() ?? [])
      const entries: SitemapEntry[] = [
        { path: '/', changefreq: 'weekly', priority: '1.0' },
        { path: '/studio', changefreq: 'weekly', priority: '0.9' },
        { path: '/privacy', changefreq: 'yearly', priority: '0.3' },
        { path: '/terms', changefreq: 'yearly', priority: '0.3' },
        { path: '/refund', changefreq: 'yearly', priority: '0.3' },
        ...marketingEntries,
      ]
      const expanded: SitemapEntry[] = []
      for (const entry of entries) {
        const locales = pageLocales(entry.path)
        if (locales?.length) {
          const alternates = [
            ...locales.map(code => ({ hreflang: code as string, href: publicHref(entry.path, code) })),
            { hreflang: 'x-default', href: publicHref(entry.path, 'en') },
          ]
          for (const locale of locales) {
            expanded.push({ ...entry, path: publicHref(entry.path, locale), alternates })
          }
        } else if (entry.alternates?.length) {
          expanded.push(entry)
          for (const alt of entry.alternates) {
            if (alt.hreflang !== 'x-default' && alt.href.startsWith('/')) {
              expanded.push({ ...entry, path: alt.href })
            }
          }
        } else {
          expanded.push(entry)
        }
      }
      const xml = renderSitemapXml(origin, expanded)
      return new Response(request.method === 'HEAD' ? null : xml, {
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }
    if (url.pathname === '/llms.txt' && ['GET', 'HEAD'].includes(request.method)) {
      const flags = {
        officialDemo: officialDemo || reqEnv.OFFICIAL_DEMO === 'true',
        testProtection: testProtection || reqEnv.TEST_PROTECTION === 'true',
      }
      if (shouldNoIndex(flags)) {
        return new Response(null, { status: 404, headers: jsonHeaders })
      }
      const origin = resolvePublicOrigin({
        siteUrl: reqEnv.SITE_URL || siteSeo.siteUrl,
        analyticsDomain: reqEnv.A7S_DOMAIN,
        requestOrigin: url.origin,
      })
      const brandName = reqEnv.BRAND_NAME?.trim() || reqEnv.SITE_TITLE?.trim() || siteSeo.siteName || siteSeo.title || starter.name
      const pages: Array<{ title: string; path: string; description?: string }> = [
        { title: 'Home', path: '/', description: siteSeo.description },
        { title: 'Studio', path: '/studio', description: 'Launch creative studio' },
      ]
      if (installed('marketing')) {
        pages.push(
          { title: 'Overview', path: '/landing' },
          { title: 'Pricing', path: '/pricing' },
          { title: 'Blog', path: '/blog' },
          { title: 'Changelog', path: '/changelog' },
        )
      }
      let posts: Array<{ slug: string; title: string; summary?: string; lang?: string }> = []
      if (marketingContent?.loadMergedBlogPosts) {
        try {
          const merged = await marketingContent.loadMergedBlogPosts(reqEnv as unknown as Record<string, unknown>)
          posts = merged
            .filter(post => post.status === undefined || post.status === 'published')
            .map(post => ({ slug: post.slug, title: post.title || post.slug, summary: post.summary, lang: post.lang }))
        } catch {
          // Blog index failure must never take down the site directory.
        }
      }
      const body = renderLlmsTxt({ origin, brandName, description: siteSeo.description, pages, posts })
      return new Response(request.method === 'HEAD' ? null : body, {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }
    if (url.pathname === '/starter-owner') {
      if (!installed('a7s') || !import.meta.env.DEV || !loopback(url)) return new Response(null, { status: 404 })
      if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } })
      return ownerPage(reqEnv, url.searchParams.get('lang') === 'zh' ? 'zh' : 'en')
    }
    if (url.pathname === '/mcp') return mcp(request, reqEnv, url)
    if (url.pathname === '/agent.md' && ['GET', 'HEAD'].includes(request.method)) {
      if (!publicGuide(reqEnv)) return new Response(null, { status: 404, headers: jsonHeaders })
      const accept = request.headers.get('Accept') ?? ''
      const type = accept.includes('text/html') && !accept.includes('text/markdown') ? 'text/plain' : 'text/markdown'
      return new Response(request.method === 'HEAD' ? null : agentGuide, {
        headers: { ...jsonHeaders, 'Content-Type': type + '; charset=utf-8', Vary: 'Accept' },
      })
    }

    if (reqEnv.TEST_PROTECTION === 'true' && ['GET', 'HEAD'].includes(request.method)) {
      // Worker-first routing gates sample files. The app shell's hashed files
      // are safe to serve before sign-in.
      if (/^\/assets\/[a-z0-9_.-]+\.[a-z0-9]+$/i.test(url.pathname)) {
        const assetResponse = await reqEnv.ASSETS.fetch(request)
        if (assetResponse.status === 404) {
          return new Response(null, {
            status: 404,
            headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
          })
        }
        return assetResponse
      }
      if (url.pathname.startsWith('/sample/')) {
        if (!await signedIn(request, reqEnv)) return json({ error: 'sign_in_required' }, 401)
        if (!previewFiles.has(url.pathname.slice('/sample/'.length))) return json({ error: 'asset_missing' }, 404)
        const media = await reqEnv.ASSETS.fetch(request)
        const headers = new Headers(media.headers)
        headers.set('Cache-Control', 'private, no-store')
        return new Response(media.body, { status: media.status, headers })
      }
    }
    // Missing /assets/* requests that fall through Static Assets must never render SSR,
    // emit Set-Cookie, or receive an immutable cache header.
    if (url.pathname.startsWith('/assets/') && ['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, {
        status: 404,
        headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
      })
    }
    const isDemoLocked = officialDemo || reqEnv.OFFICIAL_DEMO === 'true'
    const publicSiteConfig = ['GET', 'HEAD'].includes(request.method)
      ? await resolveRequestPublicSiteConfig(reqEnv, isDemoLocked)
      : undefined
    const viewAsSession = await resolveActiveViewAsSession(request, reqEnv).then(r => r.session, () => null)
    const viewAsBanner = viewAsSession ? viewAsBannerDto(viewAsSession) : null
    const response = await runWithWorkerRequestContext(
      request,
      reqEnv as unknown as Record<string, unknown>,
      () => handler.fetch(request),
      { publicSiteConfig, viewAs: viewAsBanner },
    )
    let servedDraftPreview = false
    const blogMatch = /^\/blog\/([^/]+)\/?$/.exec(url.pathname)
    if (blogMatch && ['GET', 'HEAD'].includes(request.method)) {
      let slug = blogMatch[1]!
      try { slug = decodeURIComponent(slug) } catch { /* Keep raw segment. */ }
      const isDraftPreview = url.searchParams.get('preview') === '1'
      let allowDraftPreview = false
      if (isDraftPreview) {
        const principal = await resolveAdminPrincipal(request, reqEnv, accounts)
        allowDraftPreview = Boolean(
          principal &&
          principal.kind !== 'admin_agent' &&
          ((principal.kind === 'human_owner' && principal.isEnvOwner) ||
            matchPermission('admin.blog.read', principal.capabilities)),
        )
      }
      let exists = Boolean(marketingContent?.findBlogPost?.(slug))
      if (marketingContent?.resolveBlogPageSelection) {
        const selection = await marketingContent.resolveBlogPageSelection(
          slug,
          reqEnv as unknown as Record<string, unknown>,
          {
            locale: url.searchParams.get('lang') ?? undefined,
            allowDraftPreview,
            request,
          },
        )
        exists = isDraftPreview && allowDraftPreview ? selection.post !== null : selection.existsPublicly
      }
      servedDraftPreview = isDraftPreview
      if (!exists) {
        const headers = new Headers(response.headers)
        headers.set('X-Robots-Tag', 'noindex, nofollow')
        headers.set('Cache-Control', 'no-store')
        if (servedDraftPreview) headers.set('Vary', 'Cookie')
        return new Response(request.method === 'HEAD' ? null : response.body, { status: 404, headers })
      }
    }
    const contentType = response.headers.get('content-type') ?? ''
    if (request.method === 'GET' && contentType.includes('text/html')) {
      const [overrides, resolvedPublicSiteConfig] = await Promise.all([
        isDemoLocked
          ? Promise.resolve<Awaited<ReturnType<typeof resolveRuntimeThemeOverrides>>>({})
          : resolveRuntimeThemeOverrides(reqEnv as unknown as Record<string, unknown>, { officialDemo: false }),
        publicSiteConfig ? Promise.resolve(publicSiteConfig) : resolveRequestPublicSiteConfig(reqEnv, isDemoLocked),
      ])
      let html = await response.text()
      if (!isDemoLocked && (overrides.preset || overrides.mode)) {
        html = injectRuntimeThemeIntoHtml(html, overrides, siteTheme, false)
      }
      html = injectPublicSiteConfigIntoHtml(html, resolvedPublicSiteConfig)
      html = injectViewAsBannerIntoHtml(html, viewAsBanner)
      const headers = new Headers(response.headers)
      headers.delete('content-length')
      if (servedDraftPreview || viewAsBanner) {
        headers.set('Cache-Control', 'private, no-store')
        headers.set('Vary', 'Cookie')
        headers.set('X-Robots-Tag', 'noindex, nofollow')
      }
      return new Response(html, {
        status: response.status,
        statusText: response.statusText,
        headers,
      })
    }
    if (servedDraftPreview) {
      const headers = new Headers(response.headers)
      headers.set('Cache-Control', 'private, no-store')
      headers.set('Vary', 'Cookie')
      headers.set('X-Robots-Tag', 'noindex, nofollow')
      return new Response(request.method === 'HEAD' ? null : response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      })
    }
    return response
  },
}

const pipeline = composeWorkerPipeline<Env>(baseWorker, getStarterModules())

function sanitizeAssetResponse(pathname: string, response: Response): Response {
  if (!pathname.startsWith('/assets/')) return response
  if (!response.headers.has('set-cookie') && response.status !== 404) return response
  const headers = new Headers(response.headers)
  headers.delete('set-cookie')
  if (response.status === 404) {
    headers.set('Cache-Control', 'no-store')
    headers.set('X-Content-Type-Options', 'nosniff')
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

export default {
  async fetch(request: Request, env: Env, ctx?: unknown) {
    const pathname = new URL(request.url).pathname
    const waitUntil =
      ctx && typeof ctx === 'object' && 'waitUntil' in ctx && typeof (ctx as { waitUntil?: unknown }).waitUntil === 'function'
        ? (promise: Promise<unknown>) => (ctx as { waitUntil: (p: Promise<unknown>) => void }).waitUntil(promise)
        : undefined
    const response = await withViewAsGuard(request, env, () => pipeline.fetch(request, env, ctx), waitUntil)
    return withBaselineSecurityHeaders(sanitizeAssetResponse(pathname, response))
  },
  ...(pipeline.queue ? { queue: (batch: unknown, env: Env, ctx?: unknown) => pipeline.queue!(batch, env, ctx) } : {}),
  ...(pipeline.scheduled
    ? { scheduled: (controller: unknown, env: Env, ctx?: unknown) => pipeline.scheduled!(controller, env, ctx) }
    : {}),
}
