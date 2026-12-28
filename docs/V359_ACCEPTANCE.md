# V359 迭代验收

## 用户问题

第一次进入看画页时，用户需要先点击邀请 AI 才能知道本机模型是否可用。模型缺失时，原先只能看到笼统的连接失败，首屏也没有清楚说明产品会怎样帮助自己。

## 改动

- `companion/server.py` 在模型文件缺失时仍提供 `/health`，返回缺失项和可解释提示。
- `/read` 在本机视觉引擎不可用时稳定返回 503，不抛出进程空引用错误。
- `companion/launch.py` 不再因为可选模型缺失而中断网页启动，启动后会报告具体缺失项。
- `src/Letter.tsx` 在看画页轮询本机 AI 状态，区分已就绪、恢复中、缺少文件、未连接和检查中。
- 首屏增加三步引导，说明先看画面依据、说一句感受、可以随时纠正 AI。
- 503 错误优先展示服务端的具体诊断文案，并明确画作和故事仍会保留。

## 验证

```text
Python py_compile
TypeScript typecheck
Biome lint
companion tests
pnpm run quality:grounding
pnpm run build
pnpm run budget:check
pnpm run deploy:check --profile default
```

## 边界

本轮证明了缺少本地模型时的启动和首屏解释路径。真实 Qwen3-VL 读画质量、移动端真机体验、真人是否愿意持续使用，仍需在模型文件就绪后进行盲测和现场验收。
