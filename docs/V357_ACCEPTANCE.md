# V357 迭代验收

## 本轮目标

建立一个可以在每轮迭代后重复运行的 grounding 组合质量门禁，覆盖已知高风险失误，而不把它误称为真实模型或真人验收。

## 改动

新增 `companion/grounding_benchmark.py` 和命令 `pnpm run quality:grounding`，包含六个组合场景。

1. 作者纠正后的新对象不会复活旧称呼。
2. 作者点名的画面主角不能被事件角度丢掉。
3. 画面有两处独立细节时，回信不能只写一处。
4. 没有作者自述时不能把画面当心理诊断。
5. 固定回应壳连续出现后会被拒绝。
6. 并存的两种感受需要同时保留。

## 结果

```text
pnpm run quality:grounding
grounding benchmark: 6/6 passed

companion/test_grounding.py
101 tests passed
```

## 验证边界

该基线是确定性组合测试，不能替代真实 Qwen3-VL、多轮真人盲测、留存转化和移动端真机验证。
