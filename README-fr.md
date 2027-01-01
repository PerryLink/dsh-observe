<div align="center">

# dsh-observe

**Exportateur d'observabilité en arrière-plan OpenTelemetry (OTLP/HTTP) et Langfuse pour DeepSeek Harness : assainissement avant export, lots asynchrones, spool hors ligne borné et export de trajectoires**

Version actuelle `v0.3.1` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `OTLP + Langfuse` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · **Français** · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<p align="center">
  <img src="docs/assets/dsh-observe-trace-waterfall.png" alt="Vue cascade réelle des traces OTLP de dsh-observe" width="100%">
  <br><sub>Vue locale en lecture seule d'un JSON OTLP <code>/v1/traces</code> réel : compteurs de tokens préservés, secrets <code>[REDACTED]</code></sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-spool-replay.png" alt="Spool hors ligne et rejeu automatique dsh-observe" width="100%">
      <br><sub>Spool hors ligne réel (6 entrées / 5.6 KiB) vidé à la reprise (<code>observe.spooled=6</code> → <code>observe.spool_flushed=6</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-eval-trajectory.png" alt="Trajectoires d'évaluation Harbor et SkillsBench en JSONL" width="100%">
      <br><sub>Trajectoires réelles anonymisées Harbor (<code>harbor.eval.v1</code>) et SkillsBench (<code>skillsbench.v1</code>) en JSONL</sub>
    </td>
  </tr>
</table>

<!-- automd:compat -->
> Compatibilité : DSH `>=0.4.0-rc.1 <0.5.0-0` (aligné sur `0.4.1-alpha.1` et la capture d'événements en mode PTC par défaut) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Plugin communautaire, non affilié à DeepSeek
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Téléchargements npm cumulés : **17,741** (2026-08-16 au 2026-12-21, statistiques officielles npm)
<!-- /automd:npm-downloads -->

## Problème et positionnement

Les exécutions d'agents multi-tours mobilisent des dizaines d'appels LLM et d'outils, rendant les pics de latence ou de tokens difficiles à diagnostiquer depuis le seul fil de discussion ; mais un export brut risque d'exposer des secrets ou de ralentir la session. `dsh-observe` est un plugin purement en arrière-plan (sans outil modèle, commande slash ni slot UI) qui s'abonne en lecture seule à `session/event`, `session/flush` et `session/disposed` pour exporter des traces/métriques OTLP/HTTP JSON, des observations Langfuse et, depuis `0.3.0`, des trajectoires assainies Harbor (`harbor.eval.v1`) et SkillsBench (`skillsbench.v1`).

- **Désactivé par défaut, opt-in explicite** : Installé avec `enabled: false` sans aucun trafic sortant ; vérifiez l'état dans **Plugins → Installed → Observe** sur la Web UI.
- **Assainissement 3 couches avant mise en file** : Masquage exact des clés sensibles (exemptant `prompt_tokens`, `completion_tokens`, `total_tokens` et `tokenCount`), protection circulaire `WeakSet` (`[Circular]`), filtrage regex des identifiants et troncature.
- **Lots non bloquants et spool hors ligne borné** : Vidage asynchrone toutes les `5000 ms` ou `256` entrées ; repli vers `storageDomain` (`10000` entrées et plafond `10 MiB`, validation Zod au rejeu) avec réessai exponentiel.

## Architecture et flux de données

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-observe-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-observe-flow-v5-light.svg">
  <img alt="Schéma de capture, assainissement, lots et export OTLP/Langfuse de dsh-observe" src="docs/assets/dsh-observe-flow-v5-light.svg" width="100%">
</picture>

1. **Abonnement lecture seule et assainissement** : Écoute `session/event`, `session/flush` et `session/disposed`, assemble spans turn/step/tool/LLM et métriques tokens/coût, puis applique l'assainissement 3 couches avant mise en file.
2. **Lots asynchrones et spool hors ligne** : Les lots mémoire et le spool `storageDomain` respectent `batch.maxBufferRecords` et le plafond 10 MiB pour protéger disque et RAM.
3. **Export double pile et contrôle distant optionnel** : Envoie en parallèle vers OTLP/HTTP JSON (`/v1/traces`, `/v1/metrics`) et/ou Langfuse Ingestion API, exporte des trajectoires via `src/eval-export.ts` et expose Typert `observe/status` / `observe/setEnabled` si `remote.enabled: true`.

## Démarrage rapide en 3 minutes

### 1. Installer le plugin

```bash
dsh plugin --profile <name> add dsh-observe
```

### 2. Activer et configurer une destination

Le plugin est désactivé par défaut (`enabled: false`). Activez-le explicitement et configurez OTLP et/ou Langfuse dans votre profil :

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: <otlp-endpoint> # ex. OpenTelemetry Collector local sur le port 4318
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
  langfuse:
    baseUrl: <langfuse-base-url> # ex. cloud.langfuse.com ou instance auto-hébergée
    traceName: "session {session} turn {turn}"
```

### 3. Vérifier l'état

Redémarrez le profil et vérifiez `Running` dans **Plugins → Installed → Observe** sur la Web UI ; avec `remote.enabled: true`, interrogez la file via Typert `observe/status`.

## Configuration

| Clé | Défaut | Description |
| --- | --- | --- |
| `enabled` | `false` | Interrupteur global ; désactivé par défaut tant que `true` n'est pas défini. |
| `otlp.endpoint` | `—` | Adresse de base OTLP/HTTP (cible `/v1/traces` et `/v1/metrics`). |
| `otlp.serviceName` | `deepseek-harness` | Attribut de ressource OTLP `service.name`. |
| `langfuse.baseUrl` | Défaut cloud Langfuse | Adresse de base Langfuse Ingestion API (cloud ou auto-hébergé). |
| `langfuse.traceName` | `session {session} turn {turn}` | Modèle de nom des traces Langfuse. |
| `capture.llm` | `true` | Capture les spans LLM, compteurs de tokens et métriques de coût estimé. |
| `llm.prompt` | `false` | Inclut le texte de prompt assaini dans les observations LLM (désactivé par défaut). |
| `llm.reasoning` | `false` | Capture le contenu de raisonnement du modèle (désactivé par défaut). |
| `batch.maxBufferRecords` | `10000` | Nombre max d'entrées du spool hors ligne (éviction FIFO + plafond 10 MiB). |
| `remote.enabled` | `false` | Active le contrôle distant Typert `observe` (`observe/status`, `observe/setEnabled`). |

## Confidentialité, fiabilité et export d'évaluation

- **Confidentialité par défaut** : `llm.prompt` et `llm.reasoning` valent `false` par défaut ; même activés, les textes subissent l'assainissement complet 3 couches.
- **Aucun blocage de session** : Les envois HTTP sont asynchrones avec backoff exponentiel ; une panne de backend ne lève jamais d'erreur dans la session active.
- **Export de trajectoires (`0.3.0`)** : `src/eval-export.ts` génère des trajectoires JSON/JSONL assainies Harbor (`harbor.eval.v1`) et SkillsBench (`skillsbench.v1`).

## Documentation et licence

- Sécurité et confidentialité : [SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- Journal des modifications : [CHANGELOG.md](CHANGELOG.md)
- Licence : Distribué sous [Apache License 2.0](LICENSE).
