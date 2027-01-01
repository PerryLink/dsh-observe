<!--
  README vNext 草案（不覆盖根 README.md，避免触发 11 语 README 同步门禁）
  定稿并同步各语言版本后再替换根目录 README.md。
  注：发布前可按需补全 Shields 徽章与仓库绝对链接。
-->

# dsh-observe

**零 Prompt 注入、默认静默的 DeepSeek Harness 生产级可观测性与评测轨迹导出插件。**

`v0.3.1` · `Apache-2.0` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `17,741 npm downloads`

![dsh-observe hero](docs/assets/dsh-observe-hero-zh-light.webp)

---

## 为什么是 dsh-observe？

多数 Agent 可观测性方案会通过包裹工具、改写系统提示词或在同步主路径里发 HTTP 请求来采集数据，结果拖慢首字延迟、破坏 KV Cache 命中率，甚至把 API Key 或隐私对话原样外发。

**dsh-observe** 只在 DeepSeek Harness 生命周期钩子上异步旁路采集，兼顾生产安全与评测复用：

- **零模型开销**：不注册任何模型工具（0 tools）、不注册斜杠命令（0 slash commands）、不向系统提示词注入任何字符，对 KV Cache 零影响。
- **默认完全静默**：`enabled: false` 开箱即静默；`llm.prompt` 与 `llm.reasoning` 默认均为 `false`，只有显式开启后才会采集相应字段。
- **入队前 3 层脱敏**：精确键名脱敏（白名单豁免 `prompt_tokens`、`completion_tokens`、`total_tokens`、`tokenCount`）、`WeakSet` 防循环引用（`[Circular]`）与凭据正则擦除，敏感信息在进入内存队列前即被清除。
- **有界离线缓冲（Offline Spool）**：每 `5000 ms` 或满 `256` 条记录异步批量发送；网络中断时落盘本地有界队列（上限 `10000` 条 / `10 MiB` 字节驱逐），恢复后经 Zod 校验与指数退避自动重放。
- **多后端导出与评测轨迹**：原生支持 OTLP/HTTP JSON（`/v1/traces`、`/v1/metrics`）与 Langfuse Ingestion API，同时可导出脱敏后的 Harbor（`harbor.eval.v1`）和 SkillsBench（`skillsbench.v1`）评测轨迹。

---

## 架构与数据流

![dsh-observe data flow](docs/assets/dsh-observe-flow-v5-light.svg)

1. **Hook 旁路监听**：订阅 DSH 会话、模型调用、工具执行与子代理生命周期事件，不阻塞主链路。
2. **Pre-Queue 3 层脱敏**：在事件入队前完成敏感键擦除、循环引用截断与正则脱敏。
3. **异步批量与离线缓冲**：内存批处理（`5000 ms` / `256` 条）直推后端；失败自动转入有界磁盘 Spool 并按指数退避重放。
4. **远端受控开关（可选）**：仅当 `remote.enabled: true` 时暴露 Typert `observe/status` 与 `observe/setEnabled` 控制接口。

---

## 60 秒快速上手

### 1. 安装插件

```bash
dsh plugin install @perrylink/dsh-observe
```

### 2. 最小安全配置（仅启用元数据遥测）

在 DSH 配置文件的 `plugins.config["@perrylink/dsh-observe"]` 中开启采集与目标后端（默认不采集 Prompt 与推理正文）：

```json
{
  "enabled": true,
  "llm": {
    "prompt": false,
    "reasoning": false
  },
  "otlp": {
    "endpoint": "http://localhost:4318"
  }
}
```

### 3. 开启评测轨迹导出（Harbor / SkillsBench）

```json
{
  "enabled": true,
  "trajectory": {
    "format": "harbor.eval.v1",
    "outputDir": "./eval-trajectories"
  }
}
```

---

## 核心能力矩阵

| 维度 | 默认值 / 行为 | 说明 |
| :--- | :--- | :--- |
| 模型工具 / 斜杠命令 | `0` / `0` | 零 System Prompt 注入，不影响 KV Cache |
| 采集总开关 | `enabled: false` | 安装后默认静默，需显式启用 |
| 敏感正文采集 | `llm.prompt: false`, `llm.reasoning: false` | 默认仅采集结构化指标与脱敏元信息 |
| 脱敏机制 | 入队前 3 层脱敏 | 精确键脱敏（豁免 token 计数字段）+ `WeakSet` + 正则 |
| 批量与离线缓冲 | `5000 ms` / `256` 条；Spool `10000` 条 / `10 MiB` | Zod 重放校验 + 指数退避，防磁盘撑爆 |
| 导出协议 | OTLP/HTTP JSON、Langfuse、Harbor、SkillsBench | 一套采集同时服务线上监控与离线评测 |
| 远端控制 | `remote.enabled: false` | 开启后支持 Typert `observe/status`、`observe/setEnabled` |

---

## 效果预览

![dsh-observe demo](docs/assets/dsh-observe-demo.gif)

插件市场卡片与详情展示：

![dsh-observe plugins card](docs/assets/dsh-observe-plugins-card-2026-12-13.png)

---

## 本地开发与门禁验证

```bash
pnpm install
pnpm run check
```

`pnpm run check` 会依次执行 lint、类型检查、单元测试、覆盖率校验、多语言 README 同步检查与构建产物校验。

---

## 相关文档

- 中文插件市场介绍：[docs/MARKET-zh.md](docs/MARKET-zh.md)
- English Marketplace Listing：[docs/MARKET-en.md](docs/MARKET-en.md)
- 分镜截屏清单：[docs/SCREENSHOT-STORYBOARD.md](docs/SCREENSHOT-STORYBOARD.md)
- 开源协议：[LICENSE](LICENSE)（Apache-2.0）
