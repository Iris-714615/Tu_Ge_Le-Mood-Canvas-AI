# 涂个乐 V376 迭代验收

## 本轮目标

让“换个角度”在没有新视觉证据时保持诚实，避免为了显得有反馈而重复旧观察或制造新含义。

## 本轮改动

- `companion/grounding.py`
  - 当 `priorObservation` 与本轮观察没有差异时，返回明确的“没有比上一轮更可靠的新细节”结果。
  - 只有发现新证据时才继续展开新观察。
- `src/Letter.tsx`
  - 在视觉观察区域展示本轮重新核对后没有新证据的状态。
- 回归测试
  - 增加无新视觉证据的 Python 单元测试和 follow 测试。

## 验证结果

- Python companion tests：168 passed
- Python compile：通过
- Biome：通过
- TypeScript：通过
- 生产构建：通过
- Bundle budget：通过
- Core tests：14 passed
- Media tests：33 passed，7 skipped
- live dialogue quality gate：F1-F12，12/12 passed
- live 质量趋势：事实覆盖率 0.667，情绪覆盖率 0.444，视觉覆盖率 0.185
- 浏览器回归：桌面 1366×900 PASS，移动 390×844 PASS
- Deploy check：通过，仅验证本地构建和 secret 名称，不代表真实生产部署

## 产品边界

真人盲测、真机验收、生产部署、留存与付费验证、绘画心理学疗效验证仍未完成。
