# 涂个乐 V384 迭代验收

## 本轮目标

让第一次使用就能看见产品价值。AI 首读已经取得的画面证据不再隐藏在用户写故事之后，而是在首读结果中直接列出至少两处可核对细节。

## 本轮改动

- `src/Letter.tsx`
  - “画面里的可核对细节”从仅有故事时显示，改为首读拿到视觉细节时就显示。
  - 保留来源标签、属性和“AI 初读仍可纠正”的边界说明。
- `companion/browser_test.py`
  - 桌面和移动端在首次邀请 AI 读画后，直接断言 API 至少有两处视觉细节，并断言页面列表至少显示两处。
  - 同一流程继续验证多情绪的作者原话顺序和逐词覆盖。

## 验证结果

- Python companion tests：179 passed。
- Python compile：通过。
- Biome：通过。
- TypeScript：通过。
- 生产构建：通过。
- 首读浏览器回归：1366×900 通过，390×844 通过，首读视觉细节列表均显示至少两处。
- live dialogue quality gate：沿用 V383 的 13/13 通过结果。本轮未修改对话服务逻辑。
- Bundle budget：通过，server gzip 772814 B，home static closure 106300 B。
- Core：14/14 通过。
- Media：33 通过，7 跳过，0 失败。
- Deploy dry-run：通过。
- Security scan：0 HIGH，0 MEDIUM，0 INFO。

## 产品边界

这轮改善了第一次使用的可见价值，但仍不能替代真人首用盲测、真机验收、真实生产模型验证、留存和付费验证。
