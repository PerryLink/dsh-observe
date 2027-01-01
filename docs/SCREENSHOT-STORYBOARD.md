# dsh-observe 分镜截屏清单（Screenshot Storyboard）

用于补充 GitHub README 与插件市场详情页的高信息密度实拍图，建议统一使用 16:9（`1600×900` 或 `1920×1080`）、清晰等宽字体与高对比度主题，并复用已有素材。

## 现有素材复用盘点

- `docs/assets/dsh-observe-hero-zh-light.webp` / `dark.webp`（中英文浅/深色 Hero 图，可直接用于首屏）
- `docs/assets/dsh-observe-flow-v5-light.svg` / `dark.svg`（架构与脱敏数据流图，可直接用于架构屏）
- `docs/assets/dsh-observe-plugins-card-2026-12-13.png`（DSH 插件市场卡片截图）
- `docs/assets/dsh-observe-demo.gif` / `dsh-observe-demo.png`（基础演示动图与静态封面）

## 建议补拍的 3 张高价值分镜

### 分镜 1：OTLP / Langfuse 真实 Trace 瀑布图（零延迟旁路证明）
- **目标文件**：`docs/assets/dsh-observe-trace-waterfall.png`
- **画面内容**：在 Grafana Tempo / Jaeger 或 Langfuse UI 中展开一条完整 DSH 会话 Trace，清晰展示 `session -> llm.turn -> tool.call` 层级 span、token 计数（`prompt_tokens`、`completion_tokens` 完整保留）以及已脱敏的属性字段（如 `authorization: "[REDACTED]"`）。
- **核心传达**：证明“3 层脱敏不误伤 token 指标，且真实链路结构清晰可读”。
- **注意事项**：截屏前确认无真实 API Key、内网域名或个人邮箱残留。

### 分镜 2：断网离线缓冲（Spool）与自动重放日志
- **目标文件**：`docs/assets/dsh-observe-spool-replay.png`
- **画面内容**：终端分屏对比——左侧展示 OTLP 后端暂时不可达时，事件写入本地 Spool 目录并显示当前条数/字节占用（远低于 `10000` 条 / `10 MiB` 上限）；右侧展示后端恢复后经 Zod 校验与指数退避自动重放成功、队列清空的状态输出。
- **核心传达**：把抽象的“有界离线缓冲”变成一眼可见的生产可靠性证据。

### 分镜 3：Harbor / SkillsBench 脱敏评测轨迹预览
- **目标文件**：`docs/assets/dsh-observe-eval-trajectory.png`
- **画面内容**：编辑器中打开导出的 `harbor.eval.v1` 或 `skillsbench.v1` JSONL 文件，高亮展示 `schemaVersion`、脱敏后的工具调用入参/出参以及步骤耗时。
- **核心传达**：直击评测工程师与研究团队的刚需——生产日志一键转为合规评测数据集。
