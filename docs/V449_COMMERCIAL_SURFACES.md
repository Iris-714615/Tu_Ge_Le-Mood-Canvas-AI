# V449 商业化账户与会员体验

## 本轮目标

把登录、语言、会员和额度从“功能入口”收敛为一套具有商业产品质感的账户体验，并把订阅意向变成可追踪的产品行为。

## 已完成

- 语言切换改为品牌内的双态切换，支持中文和 English，保留键盘与屏幕阅读器语义。
- 登录入口增加首次使用提示，已登录状态显示用户身份，首页启动时会主动恢复账户和额度。
- 会员页增加月付和年付选择，年付显示月均价和年度总价。
- 会员页增加方案选择确认条。支付未接入时使用“开通时通知我”，不会伪造付款成功。
- 登录用户的会员偏好写入 `app_membership_interest`，同一账户重复选择会更新而不会产生重复记录。
- 读画扣点由一次读画生成稳定幂等键，网络重试不会重复扣除同一笔额度。
- 本地试用过期后不再继续使用剩余额度，避免过期试用绕过方案选择。
- 版本号同步到 `2.351.0`，画册备份、构建和部署检查保持一致。

## 已验证

- `pnpm typecheck`
- `pnpm lint`
- `pnpm build`
- `pnpm test:entitlements`
- `pnpm test:account`
- `pnpm test:core`
- `pnpm test:media`
- `pnpm test:sketchbook`
- `pnpm test:companion`
- `pnpm quality:dialogue`
- `pnpm budget:check`
- `pnpm deploy:check`
- `git diff --check`
- 浏览器检查中文首页、会员页、年付切换、登录引导和 390px 移动宽度无横向溢出。

## 商业边界

真实支付、Checkout、Webhook、退款、取消订阅、续费和到期降级仍需接入正式 Commerce provider。当前页面可以验证产品价值、价格架构和订阅意向，不能作为已完成收款链路的证明。
