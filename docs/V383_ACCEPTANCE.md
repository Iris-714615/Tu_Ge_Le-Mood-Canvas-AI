# 涂个乐 V383 迭代验收

## 本轮目标

让 AI 回应真正保留作者的原话。作者说“轻松”，回信需要听见“轻松”，不能只输出内部近义分类“自在”。当画面变化和多重情绪同时存在时，最多三层作者感受都要被保留。

## 本轮改动

- `companion/grounding.py`
  - `reply_quality_signals()` 以作者原词判断情绪是否被回声，内部同义分类不再计入覆盖率。
  - 画前画后或画面变化兜底分支按原话顺序同时回声最多三层情绪。
- `companion/test_grounding.py`
  - 增加“轻松”不能被“自在”冒充的回归。
  - 增加画面变化场景同时保留“开心、担心、舍不得”的回归。
- `companion/browser_test.py`
  - 桌面和移动端直接断言 `emotionEcho` 的顺序和每一项 `mentioned=true`，同时检查情绪卡内容。

## 验证结果

- Python companion tests：179 passed。
- Python compile：通过
- Biome：通过
- TypeScript：通过
- 生产构建：通过
- 浏览器回归：1366×900 通过，390×844 通过，且 `emotionEcho` 顺序与逐词覆盖均通过
- live dialogue quality gate：13/13 通过，平均 factCoverage 0.722，emotionCoverage 0.444，visualCoverage 0.157
- Bundle budget：通过，server gzip 772844 B，home static closure 106286 B。
- Core：14/14 通过。
- Media：33 通过，7 跳过，0 失败。
- Deploy dry-run：通过。
- Security scan：0 HIGH，0 MEDIUM，0 INFO。

## 产品边界

这一轮提升了原话保真和多情绪覆盖，但仍不能替代真人盲测、Android/iPhone 真机验收、真实生产模型验证、跨设备同步、留存和付费验证。工程门通过不代表已经完成市场验证。
