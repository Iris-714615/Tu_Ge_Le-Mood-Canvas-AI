# V358 迭代验收

## 用户问题

首次使用时，如果本机视觉模型没有准备好，用户只能看到“本机 AI 暂时不可用”，不知道缺了什么，也不确定画作是否会丢失。

## 改动

- `companion/launch.py` 新增启动前依赖检查。
- 检查视觉模型、视觉投影文件和 `llama-server` 推理程序。
- 缺失时先确保网页绘画端可用，再输出明确缺失项。
- 错误文案明确说明画作和故事仍会保留。
- 新增 `companion/test_launch.py` 回归启动诊断文案。

## 验证

```text
companion/test_launch.py + companion/test_grounding.py
103 tests passed
```

## 边界

本轮改善的是本地依赖诊断和首次使用路径。真实模型的读画质量仍需在模型文件就绪后验证。
