# 涂个乐 V381 迭代验收

## 本轮目标

提升 AI 的情绪理解可见性。作者说出多种明确感受时，系统按原话与出现顺序保留最多三层，回信与界面都能让作者核对。

## 本轮改动

- `companion/grounding.py` 新增 `explicit_emotion_terms()`，只从作者自述中提取明确感受词，排除他人情绪和否定表达。
- 兜底回信不再把复杂感受压缩为前两层，最多同时回声三种作者感受。
- `src/Letter.tsx` 增加“你刚才说到”情绪层次卡，显示最多三种原话感受，并明确提示是否全部按原话留下。
- `src/paper.css` 增加情绪层次卡的移动端安全样式。
- `companion/test_grounding.py` 增加三层情绪顺序和他人情绪排除回归。
- `companion/browser_test.py` 增加“舍不得”情绪层次卡的桌面、移动端检查。

## 验证结果

- Python companion tests：176 passed。
- Python compile：通过。
- Biome：通过。
- TypeScript：通过。
- 生产构建：通过。
- Bundle budget：通过，server gzip 772717 B，home static closure 106280 B。
- Core：14/14 passed。
- Media：33 passed，7 skipped，0 failed。
- Deploy dry-run：通过。
- Security scan：0 HIGH，0 MEDIUM，0 INFO。
- Live dialogue quality gate：F1-F13，13/13 passed。平均 factCoverage 0.667，emotionCoverage 0.444，visualCoverage 0.157，这些是工程质量信号，不是用户满意度。
- Browser regression：1366×900 PASS，390×844 PASS。
- 回归确认：续聊中“舍不得”情绪层次卡可见，纠正记忆刷新链路继续通过。

## 产品边界

情绪层次卡只展示作者明确说过的词，不代表心理诊断，也不证明真人用户已经满意。真人盲测、真机验收、生产模型验证、留存和付费验证仍未完成。
