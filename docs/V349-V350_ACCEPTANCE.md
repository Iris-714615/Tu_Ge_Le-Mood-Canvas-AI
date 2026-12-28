# V349-V350 迭代验收

## 本轮完成

- 纠正状态栏只显示短摘要，降低长原话直接暴露的风险。
- 质量信号返回 `evidenceMode`，区分画面依据、作者自述以及两者并存。
- 回信状态在两类证据同时存在时明确提示分层核对。

## 自动验证

- `python companion/test_grounding.py -q`，93/93
- `pnpm typecheck`
- `pnpm lint`

仍需真实视觉模型、真人情绪共鸣、真机和市场数据验证。
