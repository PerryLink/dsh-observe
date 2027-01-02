<div align="center">

# dsh-observe

**Exportador de observabilidade em segundo plano OpenTelemetry (OTLP/HTTP) e Langfuse para o DeepSeek Harness: sanitização pré-exportação, lotes assíncronos, spool offline delimitado e exportação de trajetórias**

Versão atual `v0.3.2` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `OTLP + Langfuse` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · **Português** · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<p align="center">
  <img src="docs/assets/dsh-observe-trace-waterfall.png" alt="Cascata real de traces OTLP do dsh-observe" width="100%">
  <br><sub>Visualização local somente leitura de OTLP <code>/v1/traces</code> real: contagens de tokens preservadas, segredos em <code>[REDACTED]</code></sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-spool-replay.png" alt="Spool offline e reenvio automático do dsh-observe" width="100%">
      <br><sub>Spool offline real (6 registros / 5.6 KiB) esvaziado na recuperação (<code>observe.spooled=6</code> → <code>observe.spool_flushed=6</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-eval-trajectory.png" alt="Trajetórias de avaliação Harbor e SkillsBench em JSONL" width="100%">
      <br><sub>Trajetórias reais higienizadas Harbor (<code>harbor.eval.v1</code>) e SkillsBench (<code>skillsbench.v1</code>) em JSONL</sub>
    </td>
  </tr>
</table>

<!-- automd:compat -->
> Compatibilidade: DSH `>=0.4.0-rc.1 <0.5.0-0` (alinhado à `0.4.1-alpha.1` e captura de eventos no modo PTC padrão) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Plugin comunitário, sem vínculo oficial com a DeepSeek
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Downloads acumulados no npm: **17,741** (2026-08-16 a 2026-12-21, estatísticas oficiais do npm)
<!-- /automd:npm-downloads -->

## Problema e posicionamento

Execuções multi-turno de agentes envolvem dezenas de chamadas LLM e ferramentas, dificultando diagnosticar picos de latência ou tokens apenas pelo histórico; já exportar sem filtros arrisca vazar credenciais ou atrasar a sessão. O `dsh-observe` é um plugin puro de observabilidade em segundo plano (sem ferramentas de modelo, comandos slash ou slots de UI) que assina em somente leitura `session/event`, `session/flush` e `session/disposed` para emitir traces/métricas OTLP/HTTP JSON, observações Langfuse e, desde a `0.3.0`, trajetórias sanitizadas Harbor (`harbor.eval.v1`) e SkillsBench (`skillsbench.v1`).

- **Desativado por padrão, opt-in explícito**: Inicia com `enabled: false` e zero tráfego de saída; após habilitar, confirme em **Plugins → Installed → Observe** na Web UI.
- **Sanitização em 3 camadas antes da fila**: Mascaramento exato de chaves sensíveis (isentando `prompt_tokens`, `completion_tokens`, `total_tokens` e `tokenCount`), proteção circular com `WeakSet` (`[Circular]`), limpeza por regex de credenciais e truncamento.
- **Lotes não bloqueantes e spool offline delimitado**: Envia assincronamente a cada `5000 ms` ou `256` registros; em falhas grava em `storageDomain` (limite de `10000` registros e `10 MiB`, validação Zod no reenvio) com backoff exponencial.

## Arquitetura e fluxo de dados

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-observe-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-observe-flow-v5-light.svg">
  <img alt="Diagrama de captura, sanitização, lotes e exportação OTLP/Langfuse do dsh-observe" src="docs/assets/dsh-observe-flow-v5-light.svg" width="100%">
</picture>

1. **Assinatura somente leitura e sanitização**: Ouve `session/event`, `session/flush` e `session/disposed`, monta spans de turn/step/tool/LLM e métricas de tokens/custo e aplica sanitização em 3 camadas antes de enfileirar.
2. **Lotes assíncronos e spool offline**: Os lotes em memória e o spool em `storageDomain` respeitam `batch.maxBufferRecords` e o limite de 10 MiB para proteger disco e memória.
3. **Exportação dual e controle remoto opcional**: Envia em paralelo para OTLP/HTTP JSON (`/v1/traces`, `/v1/metrics`) e/ou Langfuse Ingestion API, exporta trajetórias via `src/eval-export.ts` e expõe Typert `observe/status` / `observe/setEnabled` com `remote.enabled: true`.

## Início rápido em 3 minutos

### 1. Instalar o plugin

```bash
dsh plugin --profile <name> add dsh-observe
```

### 2. Habilitar e configurar o destino

O plugin vem desativado (`enabled: false`). Habilite explicitamente e defina o destino OTLP e/ou Langfuse no perfil:

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: <otlp-endpoint> # ex.: OpenTelemetry Collector local na porta 4318
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
  langfuse:
    baseUrl: <langfuse-base-url> # ex.: cloud.langfuse.com ou instância própria
    traceName: "session {session} turn {turn}"
```

### 3. Verificar prontidão

Reinicie o perfil e confirme `Running` em **Plugins → Installed → Observe** na Web UI; com `remote.enabled: true`, consulte a fila em tempo real via Typert `observe/status`.

## Configuração

| Chave | Padrão | Descrição |
| --- | --- | --- |
| `enabled` | `false` | Chave geral; desativada por padrão até definir explicitamente `true`. |
| `otlp.endpoint` | `—` | Endereço base OTLP/HTTP (envia para `/v1/traces` e `/v1/metrics`). |
| `otlp.serviceName` | `deepseek-harness` | Atributo `service.name` reportado ao OTLP. |
| `langfuse.baseUrl` | Padrão nuvem Langfuse | Endereço base da Langfuse Ingestion API (nuvem ou auto-hospedado). |
| `langfuse.traceName` | `session {session} turn {turn}` | Modelo de nome para traces no Langfuse. |
| `capture.llm` | `true` | Captura spans LLM, contagem de tokens e métricas estimadas de custo. |
| `llm.prompt` | `false` | Inclui texto de prompt sanitizado nas observações LLM (desativado por padrão). |
| `llm.reasoning` | `false` | Captura conteúdo de raciocínio do modelo (desativado por padrão). |
| `batch.maxBufferRecords` | `10000` | Limite de registros no spool offline (descarte FIFO junto ao teto de 10 MiB). |
| `remote.enabled` | `false` | Expõe controle remoto Typert `observe` (`observe/status`, `observe/setEnabled`). |

## Privacidade, confiabilidade e exportação de avaliação

- **Privacidade por padrão**: `llm.prompt` e `llm.reasoning` vêm como `false`; mesmo ativando texto, toda entrada passa pela sanitização em 3 camadas.
- **Zero bloqueio na sessão**: Todo envio HTTP é assíncrono com backoff exponencial; indisponibilidade do backend nunca lança erros na sessão ativa.
- **Exportação de avaliação (`0.3.0`)**: `src/eval-export.ts` produz trajetórias JSON/JSONL sanitizadas para Harbor (`harbor.eval.v1`) e SkillsBench (`skillsbench.v1`).

## Leitura complementar e licença

- Segurança e privacidade: [SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- Histórico de alterações: [CHANGELOG.md](CHANGELOG.md)
- Licença: Distribuído sob a [Apache License 2.0](LICENSE).
