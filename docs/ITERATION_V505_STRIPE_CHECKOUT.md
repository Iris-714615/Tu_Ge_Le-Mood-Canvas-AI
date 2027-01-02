# V505 Stripe Checkout 适配器验收记录

## 本轮突破

V504 已经能统一表达支付 readiness，但供应商实现仍是占位状态。V505 将 Stripe 推进到可配置的服务端 Checkout 适配器边界。服务端从套餐目录得到金额和周期，创建 Stripe Subscription Checkout Session，并把订单、账号、套餐和周期写入 metadata，便于后续 webhook 对账。

## 安全边界

- 私钥只从服务端环境读取，不进入客户端响应。
- success_url 和 cancel_url 必须是 HTTPS，拒绝用户信息和片段。
- 供应商返回的 Session ID 必须符合 Stripe Checkout Session 形状，支付地址必须经过 HTTPS 校验。
- 非 2xx、超时、非法 JSON、超大响应和不符合 schema 的响应都会变成不可用状态。
- Waffo 与 Dodo 仍保持明确的适配器待接入状态。
- 本地 mock 测试不代表真实扣款、续费、退款或支付沙盒验收。

## 验收范围

| 项目 | 结果 | 证据 |
| --- | --- | --- |
| Stripe 请求方法与地址 | 通过 | `tests/billing-v505.mjs` |
| 月付订阅字段 | 通过 | `line_items[0][price_data][recurring][interval]` 为 `month` |
| 订单元数据和幂等键 | 通过 | mock fetch 请求断言 |
| 非 2xx 安全失败 | 通过 | `provider_request_failed` |
| 非法响应安全失败 | 通过 | `provider_response_invalid` |
| 请求超时 | 通过 | `provider_timeout` |
| 真实供应商扣款 | 未验证 | 未提供真实密钥与支付沙盒 |
| 真机和真实用户转化 | 未验证 | 需要后续发布验收 |
