# 涂个乐连续迭代台账

本台账承接之前的商业化、账户、订阅、AI 读画、双语、首次体验和上线目标。每轮都需要有实际代码变化、针对性自动验证，以及明确的证据边界。

| 轮次 | 版本 | 目标 | 代码变化 | 自动验证 | 证据边界 |
|---|---|---|---|---|---|
| 1 | V450 | 统一计费状态契约 | `src/billing/domain.ts` | `tests/billing-domain.mjs` | 本地状态模型，未接真实支付 |
| 2 | V451 | 匿名试用迁移规则 | `src/billing/trial-migration.ts`, `0005_trial_migrations.sql` | `tests/trial-migration.mjs` | 迁移算法已验证，未接真实 D1 并发压测 |
| 3 | V452 | 订阅意向幂等键 | `src/billing/idempotency.ts`, `src/server.ts` | `tests/idempotency.mjs` | 重复意向请求稳定，未接支付网关 |
| 4 | V453 | 账户中心概览快照 | `src/billing/account-snapshot.ts`, `/api/account/overview` | `tests/account-snapshot.mjs`, `pnpm typecheck` | 本地 API 契约已验证，未接真实账户 D1 |
| 5 | V454 | Checkout 抽象层与安全失败态 | `src/billing/checkout.ts`, `/api/billing/checkout` | `tests/checkout.mjs`, `pnpm typecheck` | 只生成报价契约，未连接支付服务商 |
| 6 | V455 | 支付状态机 | `src/billing/payment-state.ts`, `0006_billing_state.sql` | `tests/payment-state.mjs` | 状态转移和乱序事件已验证，未接真实 provider |
| 7 | V456 | Webhook 签名与重放识别 | `src/billing/webhook.ts` | `tests/webhook.mjs`, `pnpm typecheck` | 签名和去重已验证，未接真实网关回调 |
| 8 | V457 | 退款、取消与到期降级策略 | `src/billing/lifecycle.ts` | `tests/lifecycle.mjs` | 本地规则已验证，退款执行仍需支付商能力 |
| 9 | V458 | 首次使用状态机与主 CTA 语义 | `src/billing/onboarding.ts`, `src/Sketchbook.tsx` | `tests/onboarding.mjs`, `pnpm typecheck` | 本地路径分层已验证，未做独立用户转化实验 |
| 10 | V459 | 读画结果后的上下文引导 | `src/billing/result-guidance.ts`, `src/Letter.tsx` | `tests/result-guidance.mjs`, `pnpm typecheck` | 低证据和低情绪覆盖有明确追问，未做真实模型 A/B |
| 11 | V460 | 额度不足的上下文提示 | `src/billing/credits-guidance.ts`, `SubscriptionDialog.tsx` | `tests/credits-guidance.mjs`, `pnpm typecheck` | 低余额文案已分层，未验证真实付费转化 |
| 12 | V461 | 试用结束前的温和转化提示 | `src/billing/trial-conversion.ts`, `SubscriptionDialog.tsx` | `tests/trial-conversion.mjs`, `pnpm typecheck` | 提示只在临界期出现，未验证真实付费意愿 |
| 13 | V462 | 视觉证据与情绪回应分层 | `src/billing/response-layer.ts`, `src/Letter.tsx` | `tests/response-layer.mjs`, `pnpm typecheck` | 分层规则已验证，未做真实模型语义评测 |
| 14 | V463 | 用户更正的持续记忆 | `src/billing/correction-memory.ts`, `src/Letter.tsx` | `tests/correction-memory.mjs`, `pnpm typecheck` | 更正去重与上限已验证，未验证长期跨设备同步 |
| 15 | V464 | 回复去重与模板检测 | `src/billing/reply-quality.ts`, `src/Letter.tsx` | `tests/reply-quality.mjs`, `pnpm typecheck` | 本地相似度规则已验证，未替代真实模型评测 |
| 16 | V465 | 低置信度主动澄清 | `src/billing/clarify.ts`, `src/Letter.tsx` | `tests/clarify.mjs`, `pnpm typecheck` | 澄清触发规则已验证，未替代模型真实置信度 |
| 17 | V466 | 中英文文案完整扫描 | `src/billing/locale-audit.ts`, `package.json` | `pnpm quality:locale`, `pnpm typecheck` | 当前产品文案无缺失和混入中文，硬编码区域仍需持续治理 |
| 18 | V467 | 登录、订阅、读画状态视觉统一 | `src/paper.css` | `pnpm typecheck`, `pnpm build` | 新状态有视觉层级，未完成真机视觉验收 |
| 19 | V468 | 上线配置、健康检查与回滚前置 | `src/billing/launch-readiness.ts`, `/api/health/launch`, `server.ts` | `tests/launch-readiness.mjs`, `pnpm typecheck`, `pnpm build` | 配置检查可运行，真实生产密钥与迁移状态仍未验收 |
| 20 | V469 | 无 PII 产品事件契约与总验收 | `src/billing/observability.ts`, `tests/iteration-ledger.mjs` | `pnpm quality:iterations`, 完整回归 | 本地工程验收完成，真实支付、模型、真机和市场数据仍需上线后验证 |
