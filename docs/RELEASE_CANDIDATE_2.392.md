# 涂个乐 V2.392.0 发布候选说明

## 本轮交付

V2.392.0 / V490 增加了真实模型回放基准。现在可以用同一份固定样本集检查画面事实、作者原话、情绪覆盖、误读禁词和回复复读，并把离线契约结果与本地真实模型结果分开标记。

## 已验证

- `pnpm quality:replay`
- `python companion/test_replay_benchmark.py`
- `tests/model-replay.mjs`
- 现有 TypeScript、Python 和媒体回归仍需在本轮收敛后完整执行

## 证据边界

离线回放只证明评分器和样本契约稳定。只有 `pnpm quality:replay:live` 在真实本地视觉模型上完成并得到 `evidenceLevel=live_local_model`，才算获得工程上的模型回放证据。即便如此，报告仍然要求人工盲评，不能把它当成用户满意度、留存或市场验证。

真实上线前仍需要账户数据库、真实支付 provider、回调和退款演练、跨设备恢复、真机可访问性验收，以及真实用户的注册转化和第二次使用数据。
