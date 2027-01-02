# V507 订阅生命周期验收记录

## 本轮突破

V506 已经能验证 Stripe 回调并处理首单支付。V507 把“订阅制”从一次性支付推进到可持续运营的账期模型。每个 Subscription 有独立状态，每个 Invoice 有独立账期记录，续费、扣款失败、周期取消和订阅删除都可以回放和审计。

## 账期闭环

- `invoice.paid` 只为当前 Invoice 建立一条账期记录，并使用 `billing-cycle:<provider>:<invoiceId>` 幂等键发放额度。
- 首次 Checkout 产生的首期额度继续使用订单幂等键，不会被后续 `invoice.paid` 重复发放。
- 同一 Invoice 重复推送时只读取已完成的账期，返回 `invoice_already_granted`，不会再次增加余额。
- `invoice.payment_failed` 会把订阅标记为 `past_due`，账期记录为 `failed`，不会发放额度。
- `customer.subscription.updated` 保存周期起止、取消到期标志、取消时间、默认支付方式摘要和当前状态。
- `cancel_at_period_end=true` 且当前周期未结束时显示为“周期结束后停止”，当前周期权益继续有效。
- `customer.subscription.deleted` 将订阅标记为取消，并只撤销当前余额中仍然存在的可用额度，已消费额度不会被改写。

## 验收范围

| 项目 | 结果 | 证据 |
| --- | --- | --- |
| `invoice.paid` 事件归一化 | 通过 | `tests/billing-v507.mjs` |
| 账期起止时间归一化 | 通过 | `tests/billing-v507.mjs` |
| `invoice.payment_failed` 状态语义 | 通过 | `tests/billing-v507.mjs` |
| 周期取消状态语义 | 通过 | `tests/billing-v507.mjs` |
| `customer.subscription.deleted` 身份保留 | 通过 | `tests/billing-v507.mjs` |
| 订阅与账期唯一约束 | 通过 | `app-migrations/0011_subscription_lifecycle.sql`、`tests/billing-v507.mjs` |
| TypeScript | 通过 | `pnpm run typecheck` |
| 既有支付回归 | 通过 | `pnpm run test:billing` |
| 真实 Stripe 续费 | 未验证 | 需要 Stripe 沙盒、真实 endpoint secret 和可回调地址 |
| 真实退款、续费失败、真机与用户转化 | 未验证 | 需要发布环境验收 |

## 发布边界

本轮完成了代码和本地确定性测试。它没有证明真实 Stripe 沙盒、真实 D1 迁移、真实续费扣款、退款结果、真机体验或市场留存。上线前需要在独立测试环境应用 `app-migrations/0011_subscription_lifecycle.sql`，配置 Stripe webhook 事件并用测试卡完成完整账期回放。
