# `dsh-observe` 完整配置参考

本页列出 `dsh-observe` 的全部 48 个配置项。主 [README.md](../README.md) 仅保留最常用的核心开关与后端参数。

> 默认值 `enabled: false`：未显式启用前，插件不会向任何外部地址发送遥测数据。

## 总开关与后端目标

| 键 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `enabled` | `boolean` | `false` | 遥测导出总开关；为 `false` 时不注册导出管线 |
| `otlp` | `object \| null` | `null` | OTLP/HTTP JSON 导出器配置对象；为 `null` 时禁用 OTLP |
| `otlp.endpoint` | `string` | — | OTLP 基础地址（自动拼接 `/v1/traces` 与 `/v1/metrics`） |
| `otlp.serviceName` | `string` | `'deepseek-harness'` | 写入 OpenTelemetry Resource `service.name` |
| `otlp.serviceVersion` | `string` | — | 可选 Resource `service.version` |
| `otlp.headers` | `Record<string, string>` | `{}` | 附加 HTTP 请求头（如鉴权令牌） |
| `otlp.timeoutMs` | `number` | `10000` | 单次 OTLP HTTP 请求超时（毫秒） |
| `langfuse` | `object \| null` | `null` | Langfuse 导出器配置对象；为 `null` 时禁用 Langfuse |
| `langfuse.baseUrl` | `string` | `'https://cloud.langfuse.com'` | Langfuse API 根地址 |
| `langfuse.publicKey` | `string` | — | Langfuse Public Key（Basic Auth 用户名） |
| `langfuse.secretKey` | `string` | — | Langfuse Secret Key（Basic Auth 密码） |
| `langfuse.release` | `string` | — | 可选发布版本标识，写入 trace release 字段 |
| `langfuse.traceName` | `string` | `'session {session} turn {turn}'` | Langfuse trace 名称模板 |
| `langfuse.tags` | `string[]` | `[]` | 附加到每条 Langfuse trace 的标签列表 |
| `langfuse.timeoutMs` | `number` | `10000` | 单次 Langfuse HTTP 请求超时（毫秒） |

## 采集范围、内容与元数据

| 键 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `capture.turns` | `boolean` | `true` | 是否采集对话轮次（turn）span |
| `capture.steps` | `boolean` | `true` | 是否采集执行步骤（step）span |
| `capture.tools` | `boolean` | `true` | 是否采集工具调用（tool）span |
| `capture.llm` | `boolean` | `true` | 是否采集模型调用（LLM）span |
| `llm.prompt` | `boolean` | `false` | 是否采集模型输入 prompt（默认关闭，需显式开启） |
| `llm.completion` | `boolean` | `false` | 是否采集模型输出 completion（默认关闭） |
| `llm.reasoning` | `boolean` | `false` | 是否采集推理过程（`gen_ai.completion.reasoning`；默认关闭，开启前请确认合规要求） |
| `metadata.sessionId` | `boolean` | `true` | 是否在属性中包含会话 ID |
| `metadata.cwd` | `boolean` | `false` | 是否在属性中包含工作目录路径（默认关闭以防泄露本地路径） |
| `metadata.agentPreset` | `boolean` | `true` | 是否包含 Agent 预设名 |
| `metadata.model` | `boolean` | `true` | 是否包含模型标识 |

## 指标与计费单价

| 键 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `metrics.tokens` | `boolean` | `true` | 是否导出输入/输出/缓存 token 计数器指标 |
| `metrics.cost` | `boolean` | `true` | 是否按 `pricing` 规则计算并导出费用指标 |
| `metrics.contextTokens` | `boolean` | `true` | 是否导出上下文窗口占用 token 指标 |
| `pricing` | `PricingRule[]` | `[]` | 自定义模型计费表（按模型匹配每百万 token 单价，用于本地估算 `metrics.cost`） |

## 导出前脱敏与截断

| 键 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `sanitize.enabled` | `boolean` | `true` | 是否在入队前执行三层脱敏（敏感键名、凭据正则、长度截断） |
| `sanitize.redactKeys` | `string[]` | `[]` | 追加需要按字段名整值打码的键名列表 |
| `sanitize.redactPatterns` | `string[]` | `[]` | 追加自定义正则字符串，匹配内容替换为脱敏占位符 |
| `sanitize.truncatePromptChars` | `number` | `4000` | prompt 最大保留字符数 |
| `sanitize.truncateCompletionChars` | `number` | `4000` | completion 最大保留字符数 |
| `sanitize.truncateToolInputChars` | `number` | `2000` | 工具输入参数最大保留字符数 |
| `sanitize.truncateToolOutputChars` | `number` | `2000` | 工具输出结果最大保留字符数 |
| `sanitize.truncateAttributeChars` | `number` | `512` | 普通 span 属性最大保留字符数 |

## 批处理、离线缓冲、重试与远程控制

| 键 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `batch.maxRecords` | `number` | `256` | 单批最多合并导出的记录条数 |
| `batch.flushIntervalMs` | `number` | `5000` | 定时刷盘导出间隔（毫秒） |
| `batch.maxQueueRecords` | `number` | `2000` | 内存队列上限；超出后按策略丢弃或落盘 |
| `batch.maxBufferRecords` | `number` | `10000` | 本地 `storageDomain` 离线缓冲池最大记录数（读回时经 Zod 校验） |
| `batch.bufferRetryIntervalMs` | `number` | `30000` | 离线缓冲池重放重试间隔（毫秒） |
| `retry.maxAttempts` | `number` | `5` | 单批导出最大重试次数 |
| `retry.baseDelayMs` | `number` | `1000` | 指数退避初始延迟（毫秒） |
| `retry.factor` | `number` | `2` | 指数退避倍率 |
| `retry.maxDelayMs` | `number` | `60000` | 单次退避等待上限（毫秒） |
| `remote.enabled` | `boolean` | `false` | 是否注册可选 Typert 远程控制端点 `observe`（`observe/status`、`observe/setEnabled`） |
