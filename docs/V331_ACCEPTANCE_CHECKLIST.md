# 涂个乐验收清单

## 自动检查

- [ ] `python companion/test_grounding.py`
- [ ] `python -m unittest companion/test_quality_report.py`
- [ ] `PYTHONPATH=companion python -m unittest companion/test_runtime_check.py`
- [ ] `pnpm typecheck`
- [ ] `pnpm lint`
- [ ] `pnpm test:core`
- [ ] `pnpm test:media`
- [ ] `pnpm build`
- [ ] `pnpm budget:check`

## 必须单独验证

- 真实 Qwen3-VL 模型文件和 projector 可用
- 至少两位真人完成首次使用、纠正、连续对话和情绪反馈盲测
- Android 与 iPhone 真机完成画笔、导入、保存、AI 回信和离线恢复
- 生产密钥由部署环境提供，不能写入仓库

工程检查通过只说明代码链路可运行，不等于以上人工与真实模型验收完成。
