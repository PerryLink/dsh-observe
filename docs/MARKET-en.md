# Observe (`dsh-observe`)

Background OpenTelemetry (OTLP/HTTP) and Langfuse telemetry exporter for DeepSeek Harness: 3-layer pre-queue redaction, async batching, bounded offline buffering, and opt-in by default.

## Trust & Resource Footprint

| Dimension | Specification |
| :--- | :--- |
| Model tool overhead | **0 model tools**, 0 slash commands, zero system-prompt injection, zero KV Cache impact |
| Safe opt-in default | Ships with `enabled: false` (zero outbound traffic on install); `llm.prompt` & `llm.reasoning` default to `false` |
| Pre-queue sanitization | Exact sensitive-key redaction (exempting `prompt_tokens` counters), `WeakSet` circular guards, credential regex scrubbing |
| Offline resilience | Async batches every 5000 ms or 256 records; bounded `storageDomain` offline spool (10,000 records / 10 MiB) with backoff |
| Permissions | Declares only `network:egress` and `sessions:read`—read-only event subscription, non-blocking |

![dsh-observe plugin status card](docs/assets/dsh-observe-plugins-card-2026-12-13.png)

## Why a Dedicated Background Exporter

- **Zero impact on conversation flow**: Subscribes read-only to `session/event`, `session/flush`, and `session/disposed`, translating turn, step, tool, and LLM calls plus token/cost metrics into standard OTLP/HTTP JSON (`/v1/traces`, `/v1/metrics`) and Langfuse observations.
- **3-layer redaction before buffering**: Strips secrets, masks sensitive keys while keeping token counters intact, replaces circular references with `[Circular]`, and truncates oversized payloads before anything enters the export queue.
- **Sanitized evaluation trajectory export**: Supports exporting redacted Harbor (`harbor.eval.v1`) and SkillsBench (`skillsbench.v1`) JSON/JSONL traces for offline benchmarking.

![dsh-observe telemetry capture, sanitization, and export architecture](docs/assets/dsh-observe-flow-v5-light.svg)

## Quick Install

### Option 1: DSH Official Market (Recommended)

Open **Discover** in DeepSeek Harness, search for `dsh-observe` or `Observe`, and click **Install**. The exporter stays silent until you explicitly enable it and configure an endpoint.

### Option 2: CLI

```bash
dsh plugin --profile <name> add dsh-observe
```

## Minimal Configuration

Enable the plugin explicitly and configure your OTLP and/or Langfuse target:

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

Restart the profile and verify `Running` under **Plugins → Installed → Observe** in the Web UI (or query `observe/status` via Typert when `remote.enabled: true`).

## Core Configuration

| Key | Default | Description |
| :--- | :--- | :--- |
| `enabled` | `false` | Master switch; must be `true` before any telemetry is captured or exported |
| `otlp.endpoint` | `—` | OTLP/HTTP base endpoint (`/v1/traces` and `/v1/metrics` appended automatically) |
| `otlp.serviceName` | `deepseek-harness` | OTLP `service.name` resource attribute |
| `langfuse.baseUrl` | Langfuse cloud default | Langfuse Ingestion API base URL (cloud or self-hosted) |
| `capture.llm` | `true` | Capture LLM call spans, token counts, and estimated cost metrics |
| `llm.prompt` | `false` | Include redacted prompt text on LLM observations (off by default) |
| `llm.reasoning` | `false` | Include model reasoning text (off by default) |
| `batch.maxBufferRecords` | `10000` | Max offline spool records (also capped at 10 MiB total bytes) |
| `remote.enabled` | `false` | Expose Typert `observe/status` and `observe/setEnabled` controls |

## Privacy & Reliability Boundary

- Exports only structured metadata, latencies, and token counts by default—prompt and reasoning capture stay opt-in.
- Network outages degrade cleanly to the bounded local spool with exponential backoff without ever throwing into an active session.
