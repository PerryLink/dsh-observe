<div align="center">

# dsh-observe

**Background OpenTelemetry (OTLP/HTTP) and Langfuse observability exporter for DeepSeek Harness: pre-export sanitization, async batching, bounded offline spool, and eval trajectory export**

Current version `v0.3.2` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `OTLP + Langfuse` · `Apache-2.0`

[简体中文](README.md) · **English** · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<p align="center">
  <img src="docs/assets/dsh-observe-trace-waterfall.png" alt="dsh-observe real OTLP trace waterfall with token counters preserved and secrets redacted" width="100%">
  <br><sub>Real captured OTLP <code>/v1/traces</code> JSON in a local read-only waterfall view: token counts preserved, sensitive keys <code>[REDACTED]</code></sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-spool-replay.png" alt="dsh-observe offline spool and automatic replay drain" width="100%">
      <br><sub>Real offline spool (6 records / 5.6 KiB) draining to 0 on recovery (<code>observe.spooled=6</code> → <code>observe.spool_flushed=6</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-eval-trajectory.png" alt="dsh-observe redacted Harbor and SkillsBench JSONL evaluation trajectory" width="100%">
      <br><sub>Real redacted Harbor (<code>harbor.eval.v1</code>) and SkillsBench (<code>skillsbench.v1</code>) JSONL evaluation trajectories</sub>
    </td>
  </tr>
</table>

<!-- automd:compat -->
> Compatibility: DSH `>=0.4.0-rc.1 <0.5.0-0` (aligned with `0.4.1-alpha.1` and default PTC session event capture) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Community plugin, not affiliated with DeepSeek
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Cumulative npm downloads: **17,741** (2026-08-16 to 2026-12-21, official npm stats)
<!-- /automd:npm-downloads -->

## Problem & Positioning

Multi-turn agent runs span dozens of LLM calls and tool invocations, making latency spikes, token surges, and tool errors hard to diagnose from raw transcripts alone; yet naive telemetry risks leaking credentials or blocking the session loop. `dsh-observe` is a pure background observability exporter for DeepSeek Harness (no model tools, no slash commands, no UI slots) that subscribes read-only to `session/event`, `session/flush`, and `session/disposed` to emit standard OTLP/HTTP JSON traces/metrics, Langfuse observations, and—since `0.3.0`—sanitized Harbor (`harbor.eval.v1`) and SkillsBench (`skillsbench.v1`) evaluation trajectories.

- **Disabled by default, opt-in egress**: Ships with `enabled: false` so zero outbound requests happen until explicitly configured; verify status under **Plugins → Installed → Observe** in the Web UI.
- **3-layer pre-enqueue sanitization**: Applies exact sensitive-key redaction (exempting `prompt_tokens`, `completion_tokens`, `total_tokens`, and `tokenCount`), `WeakSet` circular-reference guarding (`[Circular]`), credential regex scrubbing, and character truncation before records enter the queue.
- **Non-blocking batching & bounded offline spool**: Flushes asynchronously every `5000 ms` or `256` records; buffers offline in `storageDomain` (capped at `10000` records and `10 MiB` byte eviction with Zod validation on replay) and retries with exponential backoff.

## Architecture & Data Flow

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-observe-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-observe-flow-v5-light.svg">
  <img alt="dsh-observe event capture, sanitization, batching, and OTLP/Langfuse export diagram" src="docs/assets/dsh-observe-flow-v5-light.svg" width="100%">
</picture>

1. **Read-only subscription & sanitization**: Listens to `session/event`, `session/flush`, and `session/disposed`, translating turn/step/tool/LLM spans and token/cost metrics through the 3-layer sanitizer before enqueueing.
2. **Async batching & offline spool**: Batches records in memory and spills to the `storageDomain` offline spool bounded by `batch.maxBufferRecords` and a 10 MiB byte ceiling so outages never exhaust disk or RAM.
3. **Dual-stack export & optional remote control**: Pushes concurrently to OTLP/HTTP JSON (`/v1/traces`, `/v1/metrics`) and/or the Langfuse Ingestion API, supports sanitized eval trajectory export (`src/eval-export.ts`), and optionally exposes Typert remote `observe/status` and `observe/setEnabled` when `remote.enabled: true`.

## Quick Start in 3 Minutes

### 1. Install the plugin

```bash
dsh plugin --profile <name> add dsh-observe
```

### 2. Enable and configure an export backend

The plugin starts disabled (`enabled: false`). Explicitly enable it and set an OTLP and/or Langfuse target in your profile config:

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: <otlp-endpoint> # e.g. local OpenTelemetry Collector on port 4318
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
  langfuse:
    baseUrl: <langfuse-base-url> # e.g. cloud.langfuse.com or self-hosted instance
    traceName: "session {session} turn {turn}"
```

### 3. Verify readiness

Restart the profile and check **Plugins → Installed → Observe** in the Web UI for `Running`; with `remote.enabled: true`, call Typert `observe/status` to inspect live queue depth and export counters.

## Configuration

| Key | Default | Description |
| --- | --- | --- |
| `enabled` | `false` | Master switch; disabled by default until explicitly set to `true`. |
| `otlp.endpoint` | `—` | Base OTLP/HTTP endpoint (targets `/v1/traces` and `/v1/metrics`). |
| `otlp.serviceName` | `deepseek-harness` | `service.name` resource attribute reported to OTLP. |
| `langfuse.baseUrl` | Langfuse cloud default | Langfuse Ingestion API base address (cloud or self-hosted). |
| `langfuse.traceName` | `session {session} turn {turn}` | Naming template for Langfuse traces. |
| `capture.llm` | `true` | Captures LLM call spans, token counts, and estimated cost metrics. |
| `llm.prompt` | `false` | Includes sanitized prompt text in LLM observations (off by default). |
| `llm.reasoning` | `false` | Includes model reasoning content in observations (off by default). |
| `batch.maxBufferRecords` | `10000` | Maximum offline spool record count (FIFO eviction alongside the 10 MiB byte cap). |
| `remote.enabled` | `false` | Exposes Typert remote `observe` actions (`observe/status`, `observe/setEnabled`). |

## Privacy, Reliability & Eval Export

- **Privacy by default**: `llm.prompt` and `llm.reasoning` default to `false`, exporting only structured spans, timings, and token metrics; enabling text capture still enforces full 3-layer sanitization.
- **Zero impact on session flow**: Outbound HTTP delivery runs asynchronously with exponential backoff; backend downtime falls back to the bounded offline spool without throwing into active sessions.
- **Eval trajectory export (`0.3.0`)**: `src/eval-export.ts` outputs sanitized Harbor (`harbor.eval.v1`) and SkillsBench (`skillsbench.v1`) JSON/JSONL trajectories for offline benchmarking.

## Further Reading & License

- Security & privacy: [SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- Changelog: [CHANGELOG.md](CHANGELOG.md)
- License: Released under the [Apache License 2.0](LICENSE).
