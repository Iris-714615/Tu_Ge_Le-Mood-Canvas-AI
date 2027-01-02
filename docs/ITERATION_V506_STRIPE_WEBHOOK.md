# V506 Stripe Webhook 回调验收记录

## 本轮突破

V505 已经可以由服务端创建 Stripe Checkout Session。V506 把支付链路继续推进到回调入口，让 Stripe 发送的原始请求必须先通过 `Stripe-Signature` 验证，再进入现有订单状态机和额度发放逻辑。

## 回调处理

- 解析 `t` 时间戳和一个或多个 `v1` 签名。
- 对 `timestamp.rawBody` 计算 HMAC-SHA256，并使用常量时间比较。
- 默认限制五分钟时间偏差，拒绝缺失、伪造、过期和格式异常的签名。
- 支持 Checkout Session 完成、异步成功、异步失败和过期事件。
- Checkout Session 创建时把同一组订单元数据写入 PaymentIntent，支持 `charge.refunded` 全额退款事件找到原订单。
- 从 Checkout Session 读取订单引用、账号、套餐、周期、支付引用、总金额和币种。
- 未完成支付的 `checkout.session.completed` 保持 `payment_pending`，避免异步支付尚未确认就发放额度。
- 全额 `charge.refunded` 转成内部 `payment_refunded`，部分退款被记录为已接收但不会进入全额撤权路径。
- 转成内部 `payment_succeeded`、`payment_pending`、`payment_failed`、`payment_refunded` 和 `checkout_canceled` 事件。
- 继续使用订单字段校验、事件去重、额度发放和退款撤权逻辑。

## 验收范围

| 项目 | 结果 | 证据 |
| --- | --- | --- |
| 合法 Stripe 签名 | 通过 | `tests/billing-v506.mjs` |
| 多个 `v1` 签名 | 通过 | `tests/billing-v506.mjs` |
| 过期签名 | 通过 | `tests/billing-v506.mjs` |
| 伪造签名 | 通过 | `tests/billing-v506.mjs` |
| Checkout Session 事件归一化 | 通过 | `tests/billing-v506.mjs` |
| Stripe 专用 webhook secret readiness | 通过 | `tests/billing-v506.mjs` |
| 未付款完成事件保持 pending | 通过 | `tests/billing-v506.mjs` |
| 全额退款与部分退款边界 | 通过 | `tests/billing-v506.mjs`，部分退款记录为 `partial_refund_recorded` |
| PaymentIntent 订单元数据 | 通过 | `tests/billing-v505.mjs` |
| 真实 Stripe Webhook | 未验证 | 未提供真实测试密钥和可回调地址 |
| 真实扣款、续费、退款 | 未验证 | 需要 Stripe 沙盒和人工验收 |
| 真机与真实用户转化 | 未验证 | 需要后续发布验收 |

## 发布前风险

本轮只完成服务端回调接入和本地确定性验证。真实支付仍需要在 Stripe 测试模式配置 endpoint secret，发送测试事件并确认 D1 订单状态、额度发放和退款撤权结果。
