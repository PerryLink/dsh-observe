<div align="center">

# dsh-observe

**Hintergrund-Observability-Exporter für DeepSeek Harness über OpenTelemetry (OTLP/HTTP) und Langfuse: Pre-Export-Bereinigung, asynchrones Batching, begrenzter Offline-Spool und Eval-Trajektorien-Export**

Aktuelle Version `v0.3.1` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `OTLP + Langfuse` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · **Deutsch** · [Русский](README-ru.md)

</div>

<p align="center">
  <img src="docs/assets/dsh-observe-trace-waterfall.png" alt="Echter OTLP-Trace-Wasserfall von dsh-observe" width="100%">
  <br><sub>Lokale Nur-Lese-Ansicht echter OTLP-<code>/v1/traces</code>-JSON-Daten: Token-Zähler erhalten, Secrets als <code>[REDACTED]</code></sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-spool-replay.png" alt="Offline-Spool und automatisches Replay von dsh-observe" width="100%">
      <br><sub>Echter Offline-Spool (6 Einträge / 5.6 KiB) nach Wiederherstellung geleert (<code>observe.spooled=6</code> → <code>observe.spool_flushed=6</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-eval-trajectory.png" alt="Exportierte Harbor- und SkillsBench-Evaluationstrajektorien" width="100%">
      <br><sub>Echte bereinigte Harbor- (<code>harbor.eval.v1</code>) und SkillsBench- (<code>skillsbench.v1</code>) JSONL-Trajektorien</sub>
    </td>
  </tr>
</table>

<!-- automd:compat -->
> Kompatibilität: DSH `>=0.4.0-rc.1 <0.5.0-0` (abgestimmt auf `0.4.1-alpha.1` und Standard-PTC-Sitzungsereignisse) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Community-Plugin, nicht mit DeepSeek verbunden
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Kumulierte npm-Downloads: **17,741** (2026-08-16 bis 2026-12-21, offizielle npm-Statistik)
<!-- /automd:npm-downloads -->

## Problemstellung & Positionierung

Mehrstufige Agentenläufe umfassen Dutzende LLM- und Tool-Aufrufe, sodass Latenzspitzen oder Token-Sprünge aus reinen Chat-Logs kaum diagnostizierbar sind; ungefilterte Telemetrie riskiert jedoch Zugangsdaten-Leaks oder Blockaden. `dsh-observe` ist ein reines Hintergrund-Plugin (keine Modell-Tools, Slash-Befehle oder UI-Slots), das lesend `session/event`, `session/flush` und `session/disposed` abonniert und OTLP/HTTP-JSON-Traces/Metriken, Langfuse-Beobachtungen sowie seit `0.3.0` bereinigte Harbor- (`harbor.eval.v1`) und SkillsBench- (`skillsbench.v1`) Trajektorien exportiert.

- **Standardmäßig deaktiviert, Opt-in-Versand**: Startet mit `enabled: false` ohne ausgehenden Verkehr; Statusprüfung unter **Plugins → Installed → Observe** in der Web UI.
- **3-stufige Bereinigung vor der Warteschlange**: Exakte Maskierung sensibler Schlüssel (mit Ausnahme von `prompt_tokens`, `completion_tokens`, `total_tokens`, `tokenCount`), `WeakSet`-Zyklen-Schutz (`[Circular]`), Regex-Filter für Zugangsdaten und Längenbegrenzung.
- **Nicht-blockierendes Batching & begrenzter Offline-Spool**: Asynchrones Senden alle `5000 ms` oder `256` Einträge; bei Ausfall Pufferung in `storageDomain` (`10000` Einträge und `10 MiB`-Limit, Zod-Prüfung beim Replay) mit exponentiellem Backoff.

## Architektur & Datenfluss

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-observe-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-observe-flow-v5-light.svg">
  <img alt="dsh-observe Architektur für Ereigniserfassung, Bereinigung, Batching und OTLP/Langfuse-Export" src="docs/assets/dsh-observe-flow-v5-light.svg" width="100%">
</picture>

1. **Lesendes Abonnement & Bereinigung**: Lauscht auf `session/event`, `session/flush` und `session/disposed`, bildet Turn-/Step-/Tool-/LLM-Spans sowie Token-/Kostenmetriken und bereinigt alles dreistufig vor dem Einreihen.
2. **Asynchrones Batching & Offline-Spool**: Speicher-Batches und `storageDomain`-Spool unterliegen `batch.maxBufferRecords` und der 10-MiB-Grenze, sodass Ausfälle weder Disk noch RAM erschöpfen.
3. **Dual-Stack-Export & optionale Fernsteuerung**: Sendet parallel an OTLP/HTTP JSON (`/v1/traces`, `/v1/metrics`) und/oder Langfuse Ingestion API, exportiert Eval-Trajektorien via `src/eval-export.ts` und bietet mit `remote.enabled: true` Typert `observe/status` / `observe/setEnabled`.

## Schnellstart in 3 Minuten

### 1. Plugin installieren

```bash
dsh plugin --profile <name> add dsh-observe
```

### 2. Aktivieren und Ziel konfigurieren

Das Plugin ist standardmäßig deaktiviert (`enabled: false`). Aktivieren Sie es explizit und tragen Sie OTLP- und/oder Langfuse-Ziele im Profil ein:

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: <otlp-endpoint> # z. B. lokaler OpenTelemetry Collector auf Port 4318
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
  langfuse:
    baseUrl: <langfuse-base-url> # z. B. cloud.langfuse.com oder eigene Instanz
    traceName: "session {session} turn {turn}"
```

### 3. Betriebsbereitschaft prüfen

Profil neu starten und in der Web UI unter **Plugins → Installed → Observe** auf `Running` prüfen; bei `remote.enabled: true` liefert Typert `observe/status` die aktuelle Warteschlangentiefe.

## Konfiguration

| Schlüssel | Standard | Beschreibung |
| --- | --- | --- |
| `enabled` | `false` | Hauptschalter; standardmäßig aus bis explizit `true` gesetzt wird. |
| `otlp.endpoint` | `—` | OTLP/HTTP-Basisadresse (sendet an `/v1/traces` und `/v1/metrics`). |
| `otlp.serviceName` | `deepseek-harness` | OTLP-Ressourcenattribut `service.name`. |
| `langfuse.baseUrl` | Langfuse-Cloud-Standard | Basisadresse der Langfuse Ingestion API (Cloud oder Self-Hosted). |
| `langfuse.traceName` | `session {session} turn {turn}` | Namensvorlage für Langfuse-Traces. |
| `capture.llm` | `true` | Erfasst LLM-Spans, Token-Zahlen und geschätzte Kostenmetriken. |
| `llm.prompt` | `false` | Sendet bereinigte Prompt-Texte in LLM-Beobachtungen mit (standardmäßig aus). |
| `llm.reasoning` | `false` | Erfasst Reasoning-Inhalte des Modells (standardmäßig aus). |
| `batch.maxBufferRecords` | `10000` | Maximale Eintragszahl im Offline-Spool (FIFO-Verdrängung plus 10-MiB-Limit). |
| `remote.enabled` | `false` | Aktiviert Typert-Remote-Aktionen `observe/status` und `observe/setEnabled`. |

## Datenschutz, Zuverlässigkeit & Eval-Export

- **Datenschutz ab Werk**: `llm.prompt` und `llm.reasoning` stehen standardmäßig auf `false`; selbst bei Aktivierung greift die vollständige 3-stufige Bereinigung.
- **Keine Sitzungsblockade**: Alle HTTP-Exporte laufen asynchron mit exponentiellem Backoff; Backend-Ausfälle werfen nie Fehler in aktive Sitzungen.
- **Eval-Trajektorien-Export (`0.3.0`)**: `src/eval-export.ts` exportiert bereinigte Harbor- (`harbor.eval.v1`) und SkillsBench- (`skillsbench.v1`) JSON/JSONL-Trajektorien.

## Weiterführende Dokumente & Lizenz

- Sicherheit & Datenschutz: [SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- Änderungsprotokoll: [CHANGELOG.md](CHANGELOG.md)
- Lizenz: Veröffentlicht unter [Apache License 2.0](LICENSE).
