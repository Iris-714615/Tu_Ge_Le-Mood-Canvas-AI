# 涂个乐 V377 迭代验收

## 本轮目标

让用户连续纠正多个画面对象后，AI 在较长对话中继续使用用户确认的名称和归属，不把早期确认挤出上下文，也不让旧误读重新出现。

## 本轮改动

- `companion/server.py`
  - API `corrections` 接收上限从 3 条扩大到 8 条。
- `companion/grounding.py`
  - correction ledger 保留上限从 5 条扩大到 8 条。
  - stale correction 锁定范围同步扩大，旧名称不会因为多轮对话重新获得优先级。
- `src/Letter.tsx`
  - 画作上下文保留最近 8 条作者确认对象，支持长对话连续引用。
- `companion/test_grounding.py`
  - 增加多条纠正保留、旧称呼锁定、最新对象提取和五轮 payload 持续性的单测。
- `companion/dialogue_quality_gate.py`
  - 增加 F13 五轮真实模型场景，覆盖“杯子”纠正为“外婆拿过的手铃”后的持续记忆。

## 验证结果

- Python companion tests：170 passed
- Python compile：通过
- live dialogue quality gate：F1-F13，13/13 passed
- live 质量趋势：事实覆盖率 0.722，情绪覆盖率 0.444，视觉覆盖率 0.185
- 本地服务：Web 5173、Companion 17863、llama-server 17864，`/health` ready=true，version=47
- Biome、TypeScript、生产构建、Bundle budget、Core、Media、Deploy 和浏览器回归需在本轮工程门全部完成后更新

## 产品边界

本轮证明了长对话纠正连续性，不能等同于真人盲测、真机验收、真实生产部署、留存与付费验证，也不能证明 AI 已经稳定达到人类对“看懂画面”和“理解情绪”的主观满意度。视觉覆盖率仍偏低，下一轮优先提升主动、具体、可核对的画面反馈。绘画心理学继续只作为可选交流方法，不输出诊断、潜意识结论或确定动机。
