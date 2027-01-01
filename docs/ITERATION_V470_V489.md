# 涂个乐重大突破迭代台账 V470–V489

本阶段把每轮定义为一项用户可感知的产品突破。代码、自动回归和证据边界分开记录。自动测试通过不等于真实用户、真实模型、真实支付或真机验收通过。

| 轮次 | 版本 | 重大突破 | 主要代码 | 针对性验证 | 当前边界 |
|---|---|---|---|---|---|
| 1 | V470 | 把读画变成证据优先的结构化流程 | `src/billing/reading-experience.ts` | `tests/reading-experience.mjs` | 结构化契约已验证，未替代真实模型视觉评测 |
| 2 | V471 | 从识别情绪升级为回应情绪需要 | `src/billing/emotion-needs.ts` | `tests/emotion-needs.mjs` | 需要映射已验证，未证明真实共情效果 |
| 3 | V472 | 回复重复时自动换角度 | `src/billing/reply-variation.ts` | `tests/reply-variation.mjs` | 本地相似度规则已验证，未替代长期对话评测 |
| 4 | V473 | 首次使用先得到价值再引导账户 | `src/billing/journey-state.ts` | `tests/journey-state.mjs` | 路径状态已验证，未做独立用户转化实验 |
| 5 | V474 | 画册能解释两幅画之间发生了什么 | `src/billing/artwork-timeline.ts` | `tests/artwork-timeline.mjs` | 差异解释已验证，未形成用户纵向数据 |
| 6 | V475 | 隐私成为用户可操作的选择 | `src/billing/privacy-controls.ts` | `tests/privacy-controls.mjs` | 本机策略已验证，云端删除和导出仍需生产接入 |
| 7 | V476 | 订阅从价格表变成陪伴价值阶梯 | `src/billing/subscription-catalog.ts` | `tests/subscription-catalog.mjs` | 方案推荐已验证，未接真实支付 provider |
| 8 | V477 | Checkout 具备失败恢复和幂等重试 | `src/billing/checkout-recovery.ts` | `tests/checkout-recovery.mjs` | 状态机已验证，未接真实支付回调 |
| 9 | V478 | 支付、退款和取消事件可重放核对 | `src/billing/commerce-reconciliation.ts` | `tests/commerce-reconciliation.mjs` | 本地核对已验证，未接生产 webhook |
| 10 | V479 | 账户中心具备跨设备信任概览 | `src/billing/account-devices.ts`, `AccountDialog.tsx` | `tests/account-devices.mjs`, `pnpm typecheck` | 前端控制已完成，未做真实设备会话演练 |
| 11 | V480 | 用户反馈可以驱动下一轮质量实验 | `src/billing/feedback-loop.ts` | `tests/feedback-loop.mjs` | 聚合规则已验证，未积累真实用户样本 |
| 12 | V481 | 上线评分和外部阻塞项分离 | `src/billing/launch-candidate.ts` | `tests/launch-candidate.mjs` | 评分契约已验证，未代表市场成功 |
| 13 | V482 | 双语路径和文案具备统一审计契约 | `src/billing/locale-contract.ts` | `tests/locale-contract.mjs` | 资源扫描已验证，历史硬编码仍需持续收敛 |
| 14 | V483 | 关键交互具备可访问性验收契约 | `src/billing/accessibility-contract.ts` | `tests/accessibility-contract.mjs` | 契约已验证，未完成真机辅助技术验收 |
| 15 | V484 | 结果页新增读画工作台 | `src/components/ReadingStudioPanel.tsx`, `Letter.tsx` | `tests/reading-studio-ui.mjs`, `pnpm typecheck` | UI 已接入，真实模型内容质量仍需实测 |
| 16 | V485 | 登录后账户页显示额度和下一步 | `AccountDialog.tsx` | `pnpm typecheck` | 账户接口未配置时保持安全失败 |
| 17 | V486 | 读画工作台的按钮真正推进对话 | `Letter.tsx` | `pnpm typecheck` | 本机 AI 不可用时无法验证完整对话 |
| 18 | V487 | 隐私选择出现在账户信任入口 | `AccountDialog.tsx`, `paper.css` | `pnpm typecheck` | 本机偏好已可操作，服务器策略仍需生产部署 |
| 19 | V488 | 上线健康检查给出可执行动作 | `launch-report.ts`, `server.ts` | `tests/launch-report.mjs`, `pnpm typecheck` | 本地缺生产资源时仍应返回阻塞 |
| 20 | V489 | 收敛为可审计的发布候选版本 | `release-candidate.ts`, `docs/RELEASE_CANDIDATE_2.391.md` | `tests/release-candidate.mjs`, 完整回归 | 真实支付、模型、真机、留存和市场验证仍是上线门槛 |
