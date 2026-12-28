# 涂个乐 V374 迭代验收

## 本轮目标

继续减少 AI 误读、泛化和模板化。重点验证画面变化与作者情绪同时出现时，AI 能把两类信息分层表达。

## 本轮改动

- `companion/grounding.py`
  - 画前画后存在测得变化且作者说出明确感受时，兜底回信同时保留变化和感受。
  - 明确说明两者没有被推断成因果，避免把笔迹属性心理化。
  - 模型草稿被拒绝时，在 `ask` 模式提供基于作者原话的开放追问。
  - 修正情绪词标签和情绪原词混用时的兜底兼容。
- `companion/server.py`
  - 将本轮 `replyAngle` 写入质量信号上下文，确保角度轮换指标反映实际回应。
- `companion/test_grounding.py`
  - 增加视觉变化与明确情绪分层测试。
  - 增加兜底追问测试。
  - 增加质量信号角度来源测试。
- `companion/browser_test.py`
  - 使用当前首用路径，完成画面观察后显式邀请本机 AI。
  - 修复 React hydration 时的对话框等待。
  - 覆盖桌面和移动端，包含画册卡片回看。
- `companion/privacy_test.py`
  - 使用 `domcontentloaded` 和当前邀请读画流程。
  - 指定旧画对照选择器，继续验证私密手记隔离和导出不含回信。

## 验证结果

- Python companion tests：164 passed
- Live dialogue quality gate：F1–F12，12/12 passed
- 质量趋势：事实覆盖率 0.667，情绪覆盖率 0.444，视觉覆盖率 0.185
- 浏览器回归：桌面 1366×900 PASS，移动 390×844 PASS
- 隐私回归：compare and evidence PASS，letter not in exported PNG PASS，unavailable service retains draft PASS，foreign origin and malformed image rejected PASS
- TypeScript：PASS
- Biome：PASS
- 生产构建：PASS
- Bundle budget：PASS
- Deploy check：PASS，仅验证本地构建与 secret 名称，不代表真实生产部署
- Core tests：14 passed
- Media tests：33 passed，7 skipped

## 当前边界

真人盲测、Android 或 iPhone 真机验收、真实生产部署、独立用户满意度、市场留存与付费验证仍未完成。当前质量趋势来自本机模型和工程回归，不能替代真实用户验证。

## 下一轮建议

- 增加连续三轮换角度请求，检查新视觉细节是否稳定轮换。
- 增加同一画作的长对话，验证角度、人物归属和纠正记忆在更长上下文中不漂移。
- 做一次真实用户盲评，分别评分画面准确度、情绪被理解程度、自然度和愿意继续聊的程度。
- 在真实移动设备上验收触控、输入法、滚动和本地画册持久性。
