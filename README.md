# dsh-observe

[![npm](https://img.shields.io/npm/v/dsh-observe?style=flat-square&labelColor=2B3245&color=CB3837)](https://www.npmjs.com/package/dsh-observe)
[![CI](https://img.shields.io/github/actions/workflow/status/PerryLink/dsh-observe/ci.yml?branch=main&label=CI&style=flat-square&labelColor=2B3245)](https://github.com/PerryLink/dsh-observe/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-3366CC?style=flat-square&labelColor=2B3245)](LICENSE)
[![npm downloads](https://img.shields.io/npm/dm/dsh-observe?style=flat-square&labelColor=2B3245&color=CB3837)](https://www.npmjs.com/package/dsh-observe)
[![dshfind](https://dshfind.com/api/badge/PerryLink/dsh-observe?metric=downloads)](https://dshfind.com/plugins/PerryLink/dsh-observe?ref=badge)

**把每次会话变成标准 OTLP trace 与 Langfuse 观测——导出前自动脱敏，默认关闭按需启用。**
*OpenTelemetry (OTLP/HTTP) and Langfuse observability exporter for DeepSeek Harness: turn/step/tool/LLM spans, token and cost metrics, pre-export sanitization, async batching, bounded offline buffering, and retry with backoff.*

<!-- automd:compat -->
DSH `>=0.4.0-rc.1 <0.5.0-0`（已对齐 `0.4.1-alpha.1` 与 PTC 默认模式会话事件采集）· Node `^24.22.3 || >=26.13.1` · Apache-2.0 · 最近核验 `dsh-v0.4.1-alpha.1`（2026-12-29）· 社区插件，与 DeepSeek 官方无关 · 简体中文 | [English](README-en.md)
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> npm 累计下载量：**17,741**（2026-08-16 至 2026-12-21，[官方 API 核验](https://api.npmjs.org/downloads/point/2026-08-16:2026-12-21/dsh-observe)；npm 官方口径，含 CI/镜像/爬虫）
<!-- /automd:npm-downloads -->

```sh
dsh plugin --profile <name> add dsh-observe
```

![dsh-observe 在 DeepSeek Harness Web UI 插件详情页中的真实运行状态](docs/assets/dsh-observe-plugins-card-2026-12-13.png)

## 简介

`dsh-observe` 是面向 DeepSeek Harness 的纯后台服务型可观测性导出插件（不注册模型工具、不占用斜杠命令、不插入前端插槽）。它只读订阅 `session/event`、`session/flush` 与 `session/disposed` 生命周期事件，将每次 Agent 会话转译为标准 OpenTelemetry traces/metrics 与 Langfuse observations；自 `0.3.0` 起新增脱敏 Harbor（`harbor.eval.v1`）与 SkillsBench（`skillsbench.v1`）JSON/JSONL 评测轨迹导出器（`src/eval-export.ts`）。插件默认关闭（`enabled: false`），只有在显式启用并配置后端目标后才会发起外发请求。

## 快速上手

> **前 5 分钟无焦虑验活卡**：① 安装后**默认完全关闭（`enabled: false`）**，不会自动向任何外部地址发送数据；② 需在下方配置中显式设 `enabled: true` 并填写本地/云端 endpoint 后才生效；③ 重启后在 Web UI 的 **Plugins → Installed → Observe** 看到 `Running` 即就绪（开启 `remote.enabled: true` 可通过 `observe/status` 查看实时队列深度）。

### 1. 安装插件

```sh
dsh plugin --profile <name> add dsh-observe
```

### 2. 在 profile 中显式启用并配置后端

以下示例启用 OTLP/HTTP 导出（如 Jaeger、Grafana Tempo 或本地 OpenTelemetry Collector）：

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: http://localhost:4318
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
```

如需同时或单独导出到 Langfuse，可配置 `langfuse` 段：

```yaml
dsh-observe:
  enabled: true
  langfuse:
    baseUrl: https://cloud.langfuse.com
    publicKey: ${LANGFUSE_PUBLIC_KEY}
    secretKey: ${LANGFUSE_SECRET_KEY}
    traceName: "session {session} turn {turn}"
```

重启对应 profile 后，可在 Web UI 的 **Plugins → Installed → Observe** 页面确认组件状态为 `Running`。


### 从 DSH Desktop 市场安装

所有 PerryLink 插件均可在 DSH Desktop 内置市场中浏览：**市场 → 来源 → 添加来源 → 粘贴** `https://perrylink-dsh-catalog.perrylink.workers.dev/catalog-source.json` **→ 选中**。安装仍需通过市场的 npm 身份校验与你的确认。

## 核心能力

- **双栈标准导出**：原生支持 OTLP/HTTP JSON（`/v1/traces` 与 `/v1/metrics`）及 Langfuse Ingestion API，可单开或双开，零原生二进制依赖。
- **全链路 Span 建模**：自动按 V4 会话格式（含 `role: 'tool'`）构建 `turn → step → tool / llm` 嵌套调用树，并输出 token、上下文占用与按自定义 `pricing` 表计算的费用指标。
- **入队前三层脱敏**：所有负载在进入内存队列前经过内置敏感键名打码、凭据正则清洗（`sk-`、`ghp_`、`AKIA`、Bearer、私钥块等）与按字段字符数截断。
- **异步批处理与离线缓冲**：内存批处理队列与 `storageDomain` 本地有界离线缓冲（默认上限 `10000` 条，读回时经 Zod 严格校验）配合指数退避重试，后端抖动时不会阻塞主会话。
- **可选远程控制端点**：开启 `remote.enabled` 后暴露 Typert 远程服务 `observe`（`observe/status` 与 `observe/setEnabled`），便于运行时查看状态或动态启停导出。

## 工作原理

![dsh-observe 数据流：从 session/event 到脱敏、批处理、离线缓冲与 OTLP/Langfuse 导出](docs/assets/dsh-observe-flow-v5-light.svg)

1. 插件监听 `session/event`、`session/flush` 与 `session/disposed`，在内存中折叠当前会话的 span 树与指标快照，不拦截模型或工具热路径。
2. 事件闭合时生成遥测记录，先经过三层脱敏与长度截断，再写入异步批处理队列（默认每 `5000 ms` 或满 `256` 条刷出）。
3. 导出失败时按指数退避重试（默认最多 `5` 次）；仍不可达时落盘至本地 `storageDomain` 有界缓冲池，待后端恢复后按周期自动重放。

## 命令、工具与界面

`dsh-observe` 是纯后台导出服务，**不注册**任何模型工具、斜杠命令或前端 UI 面板；在 DSH Web UI 中仅通过 **Plugins → Installed → Observe** 卡片展示运行状态。

开启 `remote.enabled: true` 后，提供以下可选 Typert 远程端点（入口导出 `./typert`）：

| 端点 | 用途 |
|---|---|
| `observe/status` | 查询当前导出器启用状态、队列深度、离线缓冲条数与最近一次导出结果 |
| `observe/setEnabled` | 在运行时动态切换导出开关，无需重启 profile |

## 配置

下表列出最常用的 10 项核心配置；全部 48 项完整参数与默认值见 [docs/configuration.md](docs/configuration.md)。

| 键 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `enabled` | `boolean` | `false` | 遥测导出总开关；默认关闭，需显式开启 |
| `otlp.endpoint` | `string` | — | OTLP/HTTP 基础地址（自动拼接 `/v1/traces` 与 `/v1/metrics`） |
| `otlp.serviceName` | `string` | `'deepseek-harness'` | OpenTelemetry Resource `service.name` |
| `langfuse.baseUrl` | `string` | `'https://cloud.langfuse.com'` | Langfuse API 根地址 |
| `langfuse.traceName` | `string` | `'session {session} turn {turn}'` | Langfuse trace 名称模板 |
| `capture.llm` | `boolean` | `true` | 是否采集模型调用（LLM）span |
| `llm.prompt` | `boolean` | `false` | 是否采集模型输入 prompt（默认关闭） |
| `llm.reasoning` | `boolean` | `false` | 是否采集推理过程 `gen_ai.completion.reasoning`（默认关闭） |
| `batch.maxBufferRecords` | `number` | `10000` | 本地 `storageDomain` 离线缓冲池最大记录数 |
| `remote.enabled` | `boolean` | `false` | 是否启用 Typert 远程控制端点 `observe` |

## 安全边界、权限与已知限制

- **默认静默**：`enabled` 默认为 `false`，且 `llm.prompt`、`llm.completion`、`llm.reasoning` 与 `metadata.cwd` 全部默认关闭，避免未授权外发对话正文或本机路径。
- **权限声明**：声明 `network:outbound`（仅向用户配置的 OTLP / Langfuse 地址发起请求）、`session:read`、`storage:write`（离线缓冲）与 `native-code:none`。详情见 [PRIVACY.md](PRIVACY.md) 与 [SECURITY.md](SECURITY.md)。
- **脱敏边界**：内置脱敏针对 API Key、Token、私钥与敏感键名，**不识别**自然语言中的姓名、手机号、邮箱等通用 PII；如有 PII 治理需求，请前置搭配 `dsh-mask`。
- **推理内容合规**：开启 `llm.reasoning` 会导出 `gen_ai.completion.reasoning` 字段，请先确认所属模型提供商条款及团队数据合规政策。

## 兼容性

- **DeepSeek Harness**：`>=0.4.0-rc.1 <0.5.0-0`（适配 V4 会话格式与 `role: 'tool'` 消息结构）。
- **Node.js**：`^24.22.3 || >=26.13.1`。
- **Cordis / Schemastery**：`@deepseek-ai/cordis ^4.0.5-alpha.1 || ^4.2.0-alpha.3`、`@deepseek-ai/schemastery ^3.18.5 || ^3.20.0-alpha.3`。
- **纯 JavaScript 实现**：无原生编译模块，支持 Linux、macOS 与 Windows。

## 扩展与进阶

- **自定义计费单价**：在 `pricing` 数组中按模型名配置每百万输入/输出/缓存 token 单价，可在离线或私有部署模型场景下输出本地估算的 `metrics.cost`。
- **追加脱敏规则**：通过 `sanitize.redactKeys` 与 `sanitize.redactPatterns` 注入企业内部工号、内网域名或专有密钥前缀，所有规则在数据进入内存队列前生效。
- **离线重放校验**：本地缓冲池写入 `storageDomain`，读回时强制通过 Zod schema 校验，自动跳过损坏记录，确保异常断电后重放不崩溃。

## FAQ

**安装后为什么在 Jaeger 或 Langfuse 里看不到数据？**
默认 `enabled: false` 且未配置后端地址。请确认已将 `enabled` 设为 `true`，填写了有效的 `otlp.endpoint` 或 `langfuse` 凭据，并重启了对应 profile。

**导出的 trace 里为什么看不到 prompt 和回复正文？**
出于隐私保护，`llm.prompt`、`llm.completion` 与 `llm.reasoning` 默认均为 `false`，默认只导出结构化 span 元数据与 token/耗时指标。需要正文时请按需开启并确认脱敏规则。

**后端服务短暂宕机时，遥测数据会丢失吗？**
不会立即丢失。导出失败时会先进行指数退避重试，超出重试次数后写入本地 `storageDomain` 有界缓冲（默认最多 `10000` 条），待后端恢复后自动重放。

## 生态与互操作

- 搭配 **[dsh-mask](https://github.com/PerryLink/dsh-mask)**：在会话进入观测管线前处理姓名、手机号、证件号等通用 PII。
- 搭配 **[dsh-fast](https://github.com/PerryLink/dsh-fast)**：`dsh-observe` 负责把长周期 trace/metrics 外发至外部监控平台，`dsh-fast` 负责在本地会话内即时拆解单次加载、compaction 与缓存命中瓶颈。
- 完整 99 个 PerryLink DSH 插件清单见 [docs/family.md](docs/family.md)。

## 开发与许可证

```sh
pnpm install
pnpm run check
pnpm run build
```

变更记录见 [CHANGELOG.md](CHANGELOG.md)，第三方许可声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。本项目采用 [Apache-2.0](LICENSE) 许可证开源。

<!-- automd:footer -->
<!-- /automd:footer -->
