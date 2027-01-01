# 可观测性（dsh-observe）

面向 DeepSeek Harness 的纯后台 OpenTelemetry（OTLP/HTTP）与 Langfuse 导出器：导出前 3 层脱敏、异步批处理、有界离线缓冲，默认关闭按需启用。

## 信任与资源边界

| 维度 | 当前规格 |
| :--- | :--- |
| 模型工具占用 | **0 个模型工具**、0 个斜杠命令、不注入系统提示词，对 KV Cache 零扰动 |
| 默认静默安全 | 安装后默认 `enabled: false`，不向任何外部地址发送请求；`llm.prompt` / `llm.reasoning` 默认关闭 |
| 导出前脱敏 | 精确敏感键遮罩（保留 `prompt_tokens` 等计数键）+ `WeakSet` 循环引用保护 + 凭据正则清洗 |
| 离线可靠缓冲 | 默认每 5000 ms 或满 256 条异步刷出；断网时写入 `storageDomain` 有界队列（10000 条 / 10 MiB）指数退避重试 |
| 权限声明 | 仅声明 `network:egress` 与 `sessions:read`，只读订阅会话事件流，不阻塞主链路 |

![dsh-observe 运行状态卡片预览](docs/assets/dsh-observe-plugins-card-2026-12-13.png)

## 为什么选后台可观测性导出器

- **不拖慢、不污染会话主链路**：纯后台只读监听 `session/event`、`session/flush` 与 `session/disposed`，把 turn、step、tool 与 LLM 调用耗时及 Token/成本指标异步批量推送至 OTLP/HTTP JSON（`/v1/traces`、`/v1/metrics`）或 Langfuse。
- **3 层脱敏防线先于入队**：在数据进入发送队列之前即完成敏感键脱敏、凭据正则清洗、循环引用防护（`[Circular]`）与字符截断，避免密钥意外外泄到外部观测平台。
- **内置脱敏评测轨迹导出**：支持导出已脱敏的 Harbor（`harbor.eval.v1`）与 SkillsBench（`skillsbench.v1`）JSON/JSONL 轨迹，便于离线基准复盘与回归分析。

![dsh-observe 采集、脱敏与双栈导出架构](docs/assets/dsh-observe-flow-v5-light.svg)

## 快速安装

### 方式一：DSH 官方市场（推荐）

在 DeepSeek Harness 打开 **Discover（插件市场）**，搜索 `dsh-observe` 或 `可观测性`，点击 **Install**。安装后处于静默关闭状态，按需配置端点后重启 profile 生效。

### 方式二：CLI 命令安装

```bash
dsh plugin --profile <name> add dsh-observe
```

## 最小配置示例

在目标 profile 配置中显式开启并填写 OTLP 或 Langfuse 目标地址：

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: <otlp-endpoint>
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
  langfuse:
    baseUrl: <langfuse-base-url>
    traceName: "session {session} turn {turn}"
```

重启 profile 后，可在 Web UI 的 **Plugins → Installed → Observe** 确认运行状态；开启 `remote.enabled: true` 后还可通过 Typert `observe/status` 查询队列深度与导出计数。

## 常用配置项

| 配置键 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `enabled` | `false` | 全局总开关；显式设为 `true` 后才开始采集与外发 |
| `otlp.endpoint` | `—` | OTLP/HTTP 接收端基址（自动拼接 `/v1/traces` 与 `/v1/metrics`） |
| `otlp.serviceName` | `deepseek-harness` | OTLP 资源 `service.name` 标识 |
| `langfuse.baseUrl` | Langfuse 云端默认值 | Langfuse Ingestion API 基址，支持云端或自建实例 |
| `capture.llm` | `true` | 是否采集 LLM 调用 span、Token 用量与估算成本 |
| `llm.prompt` | `false` | 是否附带脱敏后的 prompt 文本（默认关闭） |
| `llm.reasoning` | `false` | 是否采集模型推理内容（默认关闭） |
| `batch.maxBufferRecords` | `10000` | 离线 spool 最大条数（同时受 10 MiB 字节上限约束） |
| `remote.enabled` | `false` | 是否启用 Typert `observe/status` 与 `observe/setEnabled` |

## 隐私与安全边界

- 默认仅上报结构化元数据、耗时与 Token 计数，不采集 prompt/reasoning 正文。
- 后端不可达时自动降级写入本地有界缓冲并指数退避重试，绝不向会话抛出异常。
