# 涂个乐 V2.394.0 发布候选说明

## 本轮交付

V2.394.0 / V492 完成了真实本地视觉模型回放门槛，并修复了纠正对象和作者保留意图被拆散的问题。

正式 live 回放使用 7 个仓库固定样本，结果为 7/7 通过，平均得分 98.7，画面事实覆盖率 0.964，作者原话覆盖率 1.000，情绪覆盖率 1.000，禁止误读 0，复读最高相似度 0.333。

## 已通过

- `pnpm lint`
- `pnpm exec tsc --noEmit`
- `pnpm build`
- `pnpm test:companion`
- `pnpm quality:replay`
- `pnpm quality:replay:live`，本轮 live 结果 7/7
- `pnpm budget:check`
- `pnpm deploy:check --profile default`
- `git diff --check`

## 证据边界

live 模型门槛通过仍然需要人工盲评。当前没有真实用户规模、留存、付费意愿、真机辅助技术、真实支付 provider 和生产账户数据证据，因此这仍是可审计的工程发布候选。
