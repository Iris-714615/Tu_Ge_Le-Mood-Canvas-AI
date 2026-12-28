# V362 迭代验收

## 用户问题

V361 的动作化误读门禁覆盖了“想赖着不走”，真实模型又出现了近义的“想躺平”。同一类误读需要覆盖常见变体，避免只修一个词。

## 改动

- `invented_detail` 增加“想躺平、想窝着、躺平”等动作化扩写模式。
- 作者原话明确出现这些词时允许保留，未出现时拒绝。
- 回归测试增加“想躺平”样本。

## 验证

```text
106 Python tests passed
grounding benchmark: 6/6 passed
TypeScript typecheck passed
Biome lint passed
```

## 边界

模型仍可能产生未在规则表里的新变体，后续需要持续收集真人盲测中的误读样本，维护可解释规则而不是盲目扩大模板。
