# dsh-observe

[![npm](https://img.shields.io/npm/v/dsh-observe?style=flat-square&labelColor=2B3245&color=CB3837)](https://www.npmjs.com/package/dsh-observe)
[![CI](https://img.shields.io/github/actions/workflow/status/PerryLink/dsh-observe/ci.yml?branch=main&label=CI&style=flat-square&labelColor=2B3245)](https://github.com/PerryLink/dsh-observe/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-3366CC?style=flat-square&labelColor=2B3245)](LICENSE)
[![npm downloads](https://img.shields.io/npm/dm/dsh-observe?style=flat-square&labelColor=2B3245&color=CB3837)](https://www.npmjs.com/package/dsh-observe)
[![dshfind](https://dshfind.com/api/badge/PerryLink/dsh-observe?metric=downloads)](https://dshfind.com/plugins/PerryLink/dsh-observe?ref=badge)

**Turn every session into standard OTLP traces and Langfuse observations—sanitized before export, opt-in by configuration.**
*OpenTelemetry (OTLP/HTTP) and Langfuse observability exporter for DeepSeek Harness: turn/step/tool/LLM spans, token and cost metrics, async batching, bounded offline buffering, and retry with backoff.*

<!-- automd:compat -->
DSH `>=0.4.0-rc.1 <0.5.0-0` (verified `v0.4.0-rc.1`) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Community plugin, unaffiliated with DeepSeek · [简体中文](README.md) | English
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> npm total downloads: **17,741** (2026-08-16 to 2026-12-21, [official API](https://api.npmjs.org/downloads/point/2026-08-16:2026-12-21/dsh-observe); raw npm count incl. CI/mirrors/bots)
<!-- /automd:npm-downloads -->

```sh
dsh plugin --profile <name> add dsh-observe
```

![Real DSH Web UI screenshot showing dsh-observe Running in Plugins -> Installed](docs/assets/dsh-observe-plugins-card-2026-12-13.png)

## Overview

`dsh-observe` is a background service plugin (it registers zero model tools, zero slash commands, and zero UI slots). It subscribes read-only to DeepSeek Harness `session/event`, `session/flush`, and `session/disposed` lifecycle events and exports standard OpenTelemetry traces/metrics and Langfuse observations; since `0.3.0`, it also exports sanitized Harbor (`harbor.eval.v1`) and SkillsBench (`skillsbench.v1`) evaluation JSON/JSONL records (`src/eval-export.ts`). Exporting is disabled by default (`enabled: false`), so nothing leaves the host until you explicitly opt in and configure a backend.

## Quick Start

### 1. Install the plugin

```sh
dsh plugin --profile <name> add dsh-observe
```

### 2. Enable and configure an exporter backend

Example for OTLP/HTTP (Jaeger, Grafana Tempo, or local OpenTelemetry Collector):

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: http://localhost:4318
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
```

Or configure Langfuse (standalone or alongside OTLP):

```yaml
dsh-observe:
  enabled: true
  langfuse:
    baseUrl: https://cloud.langfuse.com
    publicKey: ${LANGFUSE_PUBLIC_KEY}
    secretKey: ${LANGFUSE_SECRET_KEY}
    traceName: "session {session} turn {turn}"
```

Restart the target profile and verify the component reports `Running` under **Plugins → Installed → Observe** in the DSH Web UI.

> **First-5-Minute Verification**:
> - **Default behavior**: Ships with `enabled: false` (zero network egress until you explicitly enable it and configure OTLP or Langfuse).
> - **Quick check**: After setting `enabled: true` and restarting, send one test message in chat and verify a new `session` / `turn` trace appears in your OTLP collector or Langfuse dashboard.
> - **Boundary**: Registers zero model tools, zero slash commands, and zero UI slots — it runs purely as a read-only background exporter.

## Core Capabilities

- **Dual-Stack Standard Export**: Native OTLP/HTTP JSON (`/v1/traces` and `/v1/metrics`) and Langfuse Ingestion API support—run either or both with zero native binary dependencies.
- **Full Span Hierarchy & Metrics**: Models V4 sessions (including `role: 'tool'`) as nested `turn → step → tool / llm` spans, alongside token, context-window, and custom `pricing`-table cost metrics.
- **Three-Layer Pre-Export Sanitization**: Redacts sensitive key names, scrubs secret patterns (`sk-`, `ghp_`, `AKIA`, Bearer tokens, private keys), and truncates oversized fields before records enter the queue.
- **Async Batching & Bounded Offline Spool**: Batches records asynchronously off the hot path and spools failed exports to a local `storageDomain` buffer (up to `10000` records by default, Zod-validated on read-back) with exponential backoff retry.
- **Optional Remote Control**: When `remote.enabled` is turned on, exposes the `observe` Typert remote (`observe/status` and `observe/setEnabled`) for runtime inspection and toggling.

## How It Works

![dsh-observe data flow from session/event through sanitization, batching, offline spool, and OTLP/Langfuse export](docs/assets/dsh-observe-flow-v5-light.svg)

1. The plugin listens to `session/event`, `session/flush`, and `session/disposed`, folding spans and metric counters in memory without intercepting the model or tool execution path.
2. Completed records pass through three-layer sanitization and character truncation before entering the async batch queue (flushing every `5000 ms` or `256` records by default).
3. Transient export failures retry with exponential backoff (up to `5` attempts by default); persistent outages spill to the bounded local `storageDomain` spool for periodic replay once the backend recovers.

## Commands, Tools & UI

`dsh-observe` runs purely in the background and registers **no** model tools, slash commands, or client panels. Its primary UI surface is the **Plugins → Installed → Observe** detail page in the DSH Web UI.

When `remote.enabled: true` is configured, it exposes the optional `./typert` remote endpoints:

| Endpoint | Purpose |
|---|---|
| `observe/status` | Inspect current enabled state, queue depth, offline buffer count, and last export status |
| `observe/setEnabled` | Toggle telemetry export at runtime without restarting the profile |

## Configuration

The table below covers the 10 most common settings. See [docs/configuration.md](docs/configuration.md) for all 48 keys and defaults.

| Key | Type | Default | Description |
|---|---|---|---|
| `enabled` | `boolean` | `false` | Master switch for telemetry export; opt-in by configuration |
| `otlp.endpoint` | `string` | — | Base OTLP/HTTP endpoint (`/v1/traces` and `/v1/metrics` appended automatically) |
| `otlp.serviceName` | `string` | `'deepseek-harness'` | OpenTelemetry Resource `service.name` |
| `langfuse.baseUrl` | `string` | `'https://cloud.langfuse.com'` | Langfuse API base URL |
| `langfuse.traceName` | `string` | `'session {session} turn {turn}'` | Langfuse trace name template |
| `capture.llm` | `boolean` | `true` | Capture LLM call spans |
| `llm.prompt` | `boolean` | `false` | Capture LLM input prompts (off by default) |
| `llm.reasoning` | `boolean` | `false` | Capture reasoning traces as `gen_ai.completion.reasoning` (off by default) |
| `batch.maxBufferRecords` | `number` | `10000` | Maximum records held in the local `storageDomain` offline buffer |
| `remote.enabled` | `boolean` | `false` | Expose optional Typert remote endpoints under `observe` |

## Security Boundaries, Permissions & Known Limitations

- **Opt-In by Default**: `enabled` defaults to `false`, and `llm.prompt`, `llm.completion`, `llm.reasoning`, and `metadata.cwd` all default to `false` so conversation content and local paths are never sent unintentionally.
- **Declared Permissions**: Requires `network:outbound` (only to your configured OTLP/Langfuse endpoints), `session:read`, `storage:write` (offline spool), and `native-code:none`. See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).
- **Sanitization Scope**: Built-in redaction targets API keys, tokens, private keys, and sensitive field names; it does **not** detect general natural-language PII (names, phone numbers, emails). Pair with `dsh-mask` for PII governance.
- **Reasoning Capture Compliance**: Enabling `llm.reasoning` exports `gen_ai.completion.reasoning`; verify provider terms and organizational compliance rules before turning it on.

## Compatibility

- **DeepSeek Harness**: `>=0.4.0-rc.1 <0.5.0-0` (V4 session format with `role: 'tool'`).
- **Node.js**: `>=24.9.0 <25 || >=26.13.1`.
- **Cordis / Schemastery**: `@deepseek-ai/cordis ^4.0.5-alpha.1 || ^4.2.0-alpha.3`, `@deepseek-ai/schemastery ^3.18.5 || ^3.20.0-alpha.3`.
- **Pure JavaScript**: Zero native addons; runs on Linux, macOS, and Windows.

## Extensions & Advanced Usage

- **Custom Pricing Tables**: Populate `pricing` with per-million-token rates per model to compute local `metrics.cost` estimates even for private or self-hosted endpoints.
- **Custom Redaction Rules**: Add organization-specific field names via `sanitize.redactKeys` and regex patterns via `sanitize.redactPatterns`; all rules run before enqueueing.
- **Resilient Offline Replay**: Buffered payloads stored in `storageDomain` are re-validated through Zod on read-back, safely skipping corrupt entries after unexpected shutdowns.

## FAQ

**Why do I see no traces in Jaeger or Langfuse right after installing?**
`enabled` defaults to `false`. Set `enabled: true`, configure `otlp.endpoint` or `langfuse` credentials in your profile, and restart the profile.

**Why are prompt and completion texts missing from exported spans?**
For privacy, `llm.prompt`, `llm.completion`, and `llm.reasoning` default to `false`; only span timings, structure, and token/cost metrics are exported until you opt in.

**What happens if my OTLP or Langfuse backend is temporarily unreachable?**
Failed batches retry with exponential backoff and then spill into the bounded local `storageDomain` buffer (up to `10000` records by default) for automatic replay once connectivity returns.

## Ecosystem & Interoperability

- Pair with **[dsh-mask](https://github.com/PerryLink/dsh-mask)** to redact natural-language PII before telemetry leaves the host.
- Pair with **[dsh-fast](https://github.com/PerryLink/dsh-fast)**: `dsh-observe` exports long-term traces and metrics to external observability backends, while `dsh-fast` diagnoses live session latency, compaction, and cache hit rate locally.
- See [docs/family.md](docs/family.md) for the full 99-plugin PerryLink DSH catalog.

## Development & License

```sh
pnpm install
pnpm run check
pnpm run build
```

See [CHANGELOG.md](CHANGELOG.md) for release history and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for third-party notices. Licensed under [Apache-2.0](LICENSE).

<!-- automd:footer -->
<!-- /automd:footer -->
