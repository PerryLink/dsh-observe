# dsh-observe

[![npm](https://img.shields.io/npm/v/dsh-observe?style=flat-square&labelColor=2B3245&color=CB3837)](https://www.npmjs.com/package/dsh-observe)
[![CI](https://img.shields.io/github/actions/workflow/status/PerryLink/dsh-observe/ci.yml?branch=main&label=CI&style=flat-square&labelColor=2B3245)](https://github.com/PerryLink/dsh-observe/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-3366CC?style=flat-square&labelColor=2B3245)](LICENSE)
[![npm downloads](https://img.shields.io/npm/dm/dsh-observe?style=flat-square&labelColor=2B3245&color=CB3837)](https://www.npmjs.com/package/dsh-observe)
[![dshfind](https://dshfind.com/api/badge/PerryLink/dsh-observe?metric=downloads)](https://dshfind.com/plugins/PerryLink/dsh-observe?ref=badge)

**Transforme cada sessão em traces OTLP padrão e observações do Langfuse — sanitizados antes da exportação e ativados sob demanda por configuração.**
*Exportador de observabilidade OpenTelemetry (OTLP/HTTP) e Langfuse para o DeepSeek Harness: spans de turno/etapa/ferramenta/LLM, métricas de tokens e custo, envio em lote assíncrono, buffer offline limitado e retry com backoff.*

<!-- automd:compat -->
DSH `>=0.4.0-rc.1 <0.5.0-0` (verificado `v0.4.0-rc.1`) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Plugin comunitário, sem afiliação com a DeepSeek · [简体中文](README.md) | [English](README-en.md) | [Español](README-es.md) | Português | [हिन्दी](README-hi.md)
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Downloads acumulados no npm: **17,741** (2026-08-16 a 2026-12-21, [API oficial](https://api.npmjs.org/downloads/point/2026-08-16:2026-12-21/dsh-observe); contagem bruta do npm incl. CI/espelhos/bots)
<!-- /automd:npm-downloads -->

```sh
dsh plugin --profile <name> add dsh-observe
```

![Real DSH Web UI screenshot showing dsh-observe Running in Plugins -> Installed](docs/assets/dsh-observe-plugins-card-2026-12-13.png)

## Visão geral

`dsh-observe` é um plugin de serviço em segundo plano (não registra ferramentas de modelo, comandos slash nem slots de UI). Ele assina em modo somente leitura os eventos de ciclo de vida `session/event`, `session/flush` e `session/disposed` do DeepSeek Harness e exporta traces/métricas OpenTelemetry padrão e observações Langfuse; desde `0.3.0`, também exporta registros sanitizados de avaliação Harbor (`harbor.eval.v1`) e SkillsBench (`skillsbench.v1`) em JSON/JSONL (`src/eval-export.ts`). A exportação vem desativada por padrão (`enabled: false`), portanto nada sai do host até que você habilite explicitamente e configure um backend.

## Início rápido

### 1. Instalar o plugin

```sh
dsh plugin --profile <name> add dsh-observe
```

### 2. Ativar e configurar um backend exportador

Exemplo para OTLP/HTTP (Jaeger, Grafana Tempo ou OpenTelemetry Collector local):

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: http://localhost:4318
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
```

Ou configure o Langfuse (isolado ou junto com OTLP):

```yaml
dsh-observe:
  enabled: true
  langfuse:
    baseUrl: https://cloud.langfuse.com
    publicKey: ${LANGFUSE_PUBLIC_KEY}
    secretKey: ${LANGFUSE_SECRET_KEY}
    traceName: "session {session} turn {turn}"
```

Reinicie o perfil alvo e confirme que o componente aparece como `Running` em **Plugins → Installed → Observe** na DSH Web UI.

## Recursos principais

- **Exportação padrão dual**: Suporte nativo a OTLP/HTTP JSON (`/v1/traces` e `/v1/metrics`) e à API de ingestão do Langfuse — execute um ou ambos com zero dependências binárias nativas.
- **Hierarquia completa de spans e métricas**: Modela sessões V4 (incluindo `role: 'tool'`) como spans aninhados `turn → step → tool / llm`, além de métricas de tokens, janela de contexto e custo via tabela `pricing` personalizada.
- **Sanitização em três camadas antes da exportação**: Redige nomes de chaves sensíveis, limpa padrões secretos (`sk-`, `ghp_`, `AKIA`, tokens Bearer, chaves privadas) e trunca campos grandes antes de enfileirar registros.
- **Envio em lote assíncrono e spool offline limitado**: Agrupa registros de forma assíncrona fora do caminho crítico e armazena exportações falhas em buffer local `storageDomain` (até `10000` registros por padrão, validados com Zod na leitura) com retry de backoff exponencial.
- **Controle remoto opcional**: Quando `remote.enabled` está ativo, expõe o remoto Typert `observe` (`observe/status` e `observe/setEnabled`) para inspeção e alternância em tempo de execução.

## Como funciona

![dsh-observe data flow from session/event through sanitization, batching, offline spool, and OTLP/Langfuse export](docs/assets/dsh-observe-flow-v5-light.svg)

1. O plugin escuta `session/event`, `session/flush` e `session/disposed`, agregando spans e contadores de métricas em memória sem interceptar o caminho de execução do modelo ou das ferramentas.
2. Registros concluídos passam por sanitização em três camadas e truncamento de caracteres antes de entrar na fila assíncrona em lote (enviando a cada `5000 ms` ou `256` registros por padrão).
3. Falhas transitórias de exportação tentam novamente com backoff exponencial (até `5` tentativas por padrão); indisponibilidades prolongadas vão para o spool local limitado `storageDomain` para reenvio periódico assim que o backend voltar.

## Comandos, ferramentas e interface

`dsh-observe` roda inteiramente em segundo plano e **não** registra ferramentas de modelo, comandos slash nem painéis de cliente. Sua superfície principal de UI é a página de detalhes **Plugins → Installed → Observe** na DSH Web UI.

Quando `remote.enabled: true` está configurado, expõe os endpoints remotos opcionais `./typert`:

| Endpoint | Finalidade |
|---|---|
| `observe/status` | Inspeciona estado ativo atual, tamanho da fila, contagem no buffer offline e status da última exportação |
| `observe/setEnabled` | Alterna a exportação de telemetria em tempo de execução sem reiniciar o perfil |

## Configuração

A tabela abaixo cobre as 10 configurações mais comuns. Veja [docs/configuration.md](docs/configuration.md) para todas as 48 chaves e padrões.

| Chave | Tipo | Padrão | Descrição |
|---|---|---|---|
| `enabled` | `boolean` | `false` | Chave geral da exportação de telemetria; opt-in por configuração |
| `otlp.endpoint` | `string` | — | Endpoint base OTLP/HTTP (`/v1/traces` e `/v1/metrics` anexados automaticamente) |
| `otlp.serviceName` | `string` | `'deepseek-harness'` | Recurso OpenTelemetry `service.name` |
| `langfuse.baseUrl` | `string` | `'https://cloud.langfuse.com'` | URL base da API do Langfuse |
| `langfuse.traceName` | `string` | `'session {session} turn {turn}'` | Modelo de nome de trace no Langfuse |
| `capture.llm` | `boolean` | `true` | Capturar spans de chamadas LLM |
| `llm.prompt` | `boolean` | `false` | Capturar prompts de entrada do LLM (desligado por padrão) |
| `llm.reasoning` | `boolean` | `false` | Capturar traces de raciocínio como `gen_ai.completion.reasoning` (desligado por padrão) |
| `batch.maxBufferRecords` | `number` | `10000` | Máximo de registros mantidos no buffer offline local `storageDomain` |
| `remote.enabled` | `boolean` | `false` | Expor endpoints remotos Typert opcionais sob `observe` |

## Limites de segurança, permissões e limitações conhecidas

- **Opt-in por padrão**: `enabled` começa como `false`, e `llm.prompt`, `llm.completion`, `llm.reasoning` e `metadata.cwd` também começam como `false` para que conteúdo da conversa e caminhos locais nunca sejam enviados acidentalmente.
- **Permissões declaradas**: Requer `network:outbound` (apenas para seus endpoints OTLP/Langfuse configurados), `session:read`, `storage:write` (spool offline) e `native-code:none`. Veja [PRIVACY.md](PRIVACY.md) e [SECURITY.md](SECURITY.md).
- **Escopo da sanitização**: A redação embutida mira chaves de API, tokens, chaves privadas e nomes de campos sensíveis; **não** detecta PII genérica em linguagem natural (nomes, telefones, e-mails). Combine com `dsh-mask` para governança de PII.
- **Conformidade na captura de raciocínio**: Ativar `llm.reasoning` exporta `gen_ai.completion.reasoning`; verifique termos do provedor e regras de conformidade da organização antes de habilitar.

## Compatibilidade

- **DeepSeek Harness**: `>=0.4.0-rc.1 <0.5.0-0` (formato de sessão V4 com `role: 'tool'`).
- **Node.js**: `>=24.9.0 <25 || >=26.13.1`.
- **Cordis / Schemastery**: `@deepseek-ai/cordis ^4.0.5-alpha.1 || ^4.2.0-alpha.3`, `@deepseek-ai/schemastery ^3.18.5 || ^3.20.0-alpha.3`.
- **JavaScript puro**: Zero addons nativos; roda em Linux, macOS e Windows.

## Extensões e uso avançado

- **Tabelas de preços personalizadas**: Preencha `pricing` com tarifas por milhão de tokens por modelo para calcular estimativas locais de `metrics.cost` mesmo em endpoints privados ou auto-hospedados.
- **Regras de redação personalizadas**: Adicione nomes de campos específicos da organização via `sanitize.redactKeys` e expressões regulares via `sanitize.redactPatterns`; todas as regras rodam antes do enfileiramento.
- **Reprodução offline resiliente**: Payloads em buffer no `storageDomain` são revalidados por Zod na leitura, ignorando com segurança entradas corrompidas após desligamentos inesperados.

## Perguntas frequentes (FAQ)

**Por que não vejo traces no Jaeger ou Langfuse logo após instalar?**
`enabled` começa como `false`. Defina `enabled: true`, configure `otlp.endpoint` ou credenciais do `langfuse` no perfil e reinicie o perfil.

**Por que textos de prompt e completion estão ausentes nos spans exportados?**
Por privacidade, `llm.prompt`, `llm.completion` e `llm.reasoning` são `false` por padrão; apenas tempos, estrutura de spans e métricas de tokens/custo são exportados até você optar por ativá-los.

**O que acontece se meu backend OTLP ou Langfuse ficar temporariamente inacessível?**
Lotes falhos tentam novamente com backoff exponencial e depois vão para o buffer local limitado `storageDomain` (até `10000` registros por padrão) para reenvio automático assim que a conectividade retornar.

## Ecossistema e interoperabilidade

- Combine com **[dsh-mask](https://github.com/PerryLink/dsh-mask)** para redigir PII em linguagem natural antes que a telemetria saia do host.
- Combine com **[dsh-fast](https://github.com/PerryLink/dsh-fast)**: `dsh-observe` exporta traces e métricas de longo prazo para backends externos de observabilidade, enquanto `dsh-fast` diagnostica localmente latência em tempo real, compactação e taxa de acerto de cache.
- Veja [docs/family.md](docs/family.md) para o catálogo completo de 99 plugins DSH da PerryLink.

## Desenvolvimento e licença

```sh
pnpm install
pnpm run check
pnpm run build
```

Veja [CHANGELOG.md](CHANGELOG.md) para o histórico de versões e [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) para avisos de terceiros. Licenciado sob [Apache-2.0](LICENSE).

<!-- automd:footer -->
<!-- /automd:footer -->
