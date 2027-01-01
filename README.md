<div align="center">

# dsh-observe

**面向 DeepSeek Harness 的 OpenTelemetry（OTLP/HTTP）与 Langfuse 后台可观测性导出器：导出前自动脱敏、异步批处理、有界离线缓冲与评测轨迹导出**

当前版本 `v0.3.1` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `OTLP + Langfuse` · `Apache-2.0`

**简体中文** · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<p align="center">
  <img src="docs/assets/dsh-observe-trace-waterfall.png" alt="dsh-observe 真实 OTLP Trace 瀑布图（保留 token 计数并脱敏敏感键）" width="100%">
  <br><sub>真实采集的 OTLP <code>/v1/traces</code> JSON 本地只读瀑布视图：保留 <code>prompt_tokens</code>/<code>completion_tokens</code>，敏感键已脱敏为 <code>[REDACTED]</code></sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-spool-replay.png" alt="dsh-observe 离线 Spool 落盘与自动重放清空" width="100%">
      <br><sub>真实断网 Spool 落盘（6 条 / 5.6 KiB）与恢复后自动重放清空（<code>observe.spooled=6</code> → <code>observe.spool_flushed=6</code>）</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-eval-trajectory.png" alt="dsh-observe Harbor 与 SkillsBench 脱敏评测轨迹导出" width="100%">
      <br><sub>真实导出脱敏后的 Harbor（<code>harbor.eval.v1</code>）与 SkillsBench（<code>skillsbench.v1</code>）JSONL 评测轨迹</sub>
    </td>
  </tr>
</table>

<!-- automd:compat -->
> 兼容性：DSH `>=0.4.0-rc.1 <0.5.0-0`（已对齐 `0.4.1-alpha.1` 与 PTC 默认模式会话事件采集） · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · 社区插件，与 DeepSeek 官方无关
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> npm 累计下载量：**17,741**（2026-08-16 至 2026-12-21，npm 官方口径）
<!-- /automd:npm-downloads -->

## 痛点与定位

多轮 Agent 执行往往跨越十余次模型调用与工具链交互，一旦出现延迟飙升、Token 激增或工具失败，仅靠会话文本很难定位根因；但直接在生产环境开启全量上报又容易泄露密钥或拖慢主链路。`dsh-observe` 是面向 DeepSeek Harness 的纯后台可观测性服务插件（不注册模型工具、不占用斜杠命令、不插入前端插槽），只读订阅 `session/event`、`session/flush` 与 `session/disposed`，将每次会话转译为标准 OTLP/HTTP JSON traces/metrics、Langfuse observations，以及 `0.3.0` 新增的脱敏 Harbor（`harbor.eval.v1`）与 SkillsBench（`skillsbench.v1`）评测轨迹。

- **默认静默关闭，按需启用**：安装后 `enabled: false`，不会向任何外部地址发送请求；重启后在 Web UI 的 **Plugins → Installed → Observe** 中可确认运行状态。
- **入队前 3 层脱敏防线**：精确敏感键遮罩（豁免 `prompt_tokens` / `completion_tokens` / `total_tokens` / `tokenCount` 等计数键）、`WeakSet` 循环引用保护（`[Circular]`）、凭据正则清洗与字符截断，在记录进入队列前即完成净化。
- **非阻塞批处理与有界离线缓冲**：默认每 `5000 ms` 或满 `256` 条异步刷出；网络中断时落盘 `storageDomain` 离线队列（默认上限 `10000` 条与 `10 MiB` 字节驱逐，重放前经 Zod 校验）并按指数退避重试。

## 架构与数据流

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-observe-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-observe-flow-v5-light.svg">
  <img alt="dsh-observe 会话事件采集、脱敏、批处理与 OTLP/Langfuse 导出架构图" src="docs/assets/dsh-observe-flow-v5-light.svg" width="100%">
</picture>

1. **只读事件订阅与脱敏**：后台监听 `session/event`、`session/flush` 与 `session/disposed`，将 turn / step / tool / LLM 调用与 Token 成本汇总为结构化记录，并在入队前执行 3 层脱敏。
2. **异步批处理与离线 Spool**：记录进入内存批次与 `storageDomain` 离线缓冲，受 `batch.maxBufferRecords` 与 10 MiB 字节上限约束，避免长时断网拖垮磁盘或内存。
3. **双栈导出与可选远端状态**：异步并发推送至 OTLP/HTTP JSON（`/v1/traces`、`/v1/metrics`）和/或 Langfuse Ingestion API，同时支持 `src/eval-export.ts` 导出脱敏评测轨迹；开启 `remote.enabled: true` 后暴露 Typert 远端 `observe/status` 与 `observe/setEnabled`。

## 3 分钟上手

### 1. 安装插件

```bash
dsh plugin --profile <name> add dsh-observe
```

### 2. 显式启用并配置导出目标

默认关闭（`enabled: false`）。在目标 profile 配置中显式开启并填写 OTLP 或 Langfuse 端点：

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: <otlp-endpoint> # 例如本地 OpenTelemetry Collector 4318 端口
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
  langfuse:
    baseUrl: <langfuse-base-url> # 例如 cloud.langfuse.com 或自建实例地址
    traceName: "session {session} turn {turn}"
```

### 3. 验证就绪状态

重启 profile 后打开 Web UI 的 **Plugins → Installed → Observe** 确认状态为 `Running`；若开启 `remote.enabled: true`，可通过 Typert `observe/status` 查询实时队列深度与导出计数。

## 配置

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `false` | 全局总开关；默认关闭，显式设为 `true` 后才开始采集与外发。 |
| `otlp.endpoint` | `—` | OTLP/HTTP 接收端基址（自动拼接 `/v1/traces` 与 `/v1/metrics`）。 |
| `otlp.serviceName` | `deepseek-harness` | 上报至 OTLP 资源的 `service.name` 标识。 |
| `langfuse.baseUrl` | Langfuse 云端默认值 | Langfuse Ingestion API 基址，支持云端或自建实例。 |
| `langfuse.traceName` | `session {session} turn {turn}` | Langfuse Trace 名称模板。 |
| `capture.llm` | `true` | 是否采集 LLM 调用 span、Token 用量与估算成本指标。 |
| `llm.prompt` | `false` | 是否随 LLM 观测附带脱敏后的 prompt 文本（默认关闭以降低隐私暴露）。 |
| `llm.reasoning` | `false` | 是否采集模型推理（reasoning）内容（默认关闭）。 |
| `batch.maxBufferRecords` | `10000` | 离线 spool 队列最大保留条数，超限时按 FIFO 驱逐并受 10 MiB 字节上限约束。 |
| `remote.enabled` | `false` | 是否启用 Typert 远端 `observe` 控制面（`observe/status`、`observe/setEnabled`）。 |

## 隐私、可靠性与评测导出

- **最小化隐私暴露**：`llm.prompt` 与 `llm.reasoning` 默认均为 `false`，仅上报结构化元数据、耗时与 Token 指标；开启文本采集时仍强制经过 3 层脱敏。
- **不阻塞会话主链路**：所有网络外发均异步执行并带指数退避重试；后端不可达时写入有界离线缓冲，不向会话抛出异常。
- **评测轨迹导出（`0.3.0`）**：内置 `src/eval-export.ts`，支持导出已脱敏的 Harbor（`harbor.eval.v1`）与 SkillsBench（`skillsbench.v1`）JSON/JSONL 轨迹，便于离线基准复盘。

## 延伸阅读与许可证

- 安全与隐私声明：[SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- 变更日志：[CHANGELOG.md](CHANGELOG.md)
- 许可证：本项目基于 [Apache License 2.0](LICENSE) 开源。
