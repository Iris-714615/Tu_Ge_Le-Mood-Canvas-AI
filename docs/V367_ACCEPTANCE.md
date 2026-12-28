# V367 迭代验收

## 本轮目标

把 V366 的结束交流修复推进为可持续的真实模型质量门，并继续减少情绪和人物关系的臆测。

## 代码改动

- `companion/server.py`
  - 记录实际临时 API key 文件，健康检查和模型请求统一从 key 文件读取。
  - 补齐 `correction_summary` 导入，修复结束交流分支在真实 API 中返回 500 的问题。
- `companion/grounding.py`
  - 结束交流识别要求第一人称或明确停止短语，避免误伤“他说不想再说”“不想再说谎了”“不想继续工作”。
  - 增加他人反应保护，作者表达“怕妈妈会嫌太空”时，不允许模型扩写成妈妈已经皱眉、失望或不满意。
- `companion/dialogue_quality_gate.py`
  - 新增 6 个真实本机模型场景的质量门。
  - 检查明确情绪、跨轮纠正、人物情绪归属、结束交流暂停和他人反应不确定性。

## 已完成验证

- Python companion tests：160 passed
- grounding benchmark：6/6 passed
- live dialogue quality gate：6/6 passed
- TypeScript typecheck：passed
- Biome lint：passed
- production build：passed
- bundle budget：passed

## 真实模型样本

- F1 轻松保留
- F2 失落保留
- F3 结束交流返回 `paused=true` 且 `next=""`
- F4 手铃纠正覆盖旧的杯子、山茶花、成都错误上下文
- F5 同事的生气没有归到作者身上，作者的庆幸被保留
- F6 痛快与担心同时保留，没有把妈妈的可能反应写成事实

## 仍然没有证明的事项

本轮没有完成真人盲测、真实手机验收、真实生产部署，也没有证明心理疗效或市场需求。live gate 证明的是固定样本下的真实本机模型回归，不等于独立用户满意度。

## 下一轮优先级

1. 扩充真实质量门到换角度、换说法、连续多轮重复和跨画纠正。
2. 建立回复外壳重复率与事实覆盖率的趋势报告。
3. 做移动浏览器和真实 Android/iPhone 触控验收。
4. 启动小规模真人盲测，分开记录“看懂画面”“接住情绪”“愿意再次使用”三项评分。
