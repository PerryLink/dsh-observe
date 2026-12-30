# dsh-observe

[![npm](https://img.shields.io/npm/v/dsh-observe?style=flat-square&labelColor=2B3245&color=CB3837)](https://www.npmjs.com/package/dsh-observe)
[![CI](https://img.shields.io/github/actions/workflow/status/PerryLink/dsh-observe/ci.yml?branch=main&label=CI&style=flat-square&labelColor=2B3245)](https://github.com/PerryLink/dsh-observe/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-3366CC?style=flat-square&labelColor=2B3245)](LICENSE)
[![npm downloads](https://img.shields.io/npm/dm/dsh-observe?style=flat-square&labelColor=2B3245&color=CB3837)](https://www.npmjs.com/package/dsh-observe)
[![dshfind](https://dshfind.com/api/badge/PerryLink/dsh-observe?metric=downloads)](https://dshfind.com/plugins/PerryLink/dsh-observe?ref=badge)

**Convierte cada sesión en trazas OTLP estándar y observaciones de Langfuse — saneadas antes de exportar y activables por configuración.**
*Exportador de observabilidad OpenTelemetry (OTLP/HTTP) y Langfuse para DeepSeek Harness: spans de turno/paso/herramienta/LLM, métricas de tokens y costos, envío por lotes asíncrono, búfer sin conexión acotado y reintentos con retroceso exponencial.*

<!-- automd:compat -->
DSH `>=0.4.0-rc.1 <0.5.0-0` (verificado `v0.4.0-rc.1`) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Plugin comunitario, sin afiliación con DeepSeek · [简体中文](README.md) | [English](README-en.md) | Español | [Português](README-pt.md) | [हिन्दी](README-hi.md)
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Descargas acumuladas en npm: **17,741** (2026-08-16 a 2026-12-21, [API oficial](https://api.npmjs.org/downloads/point/2026-08-16:2026-12-21/dsh-observe); conteo bruto de npm incl. CI/espejos/bots)
<!-- /automd:npm-downloads -->

```sh
dsh plugin --profile <name> add dsh-observe
```

![Real DSH Web UI screenshot showing dsh-observe Running in Plugins -> Installed](docs/assets/dsh-observe-plugins-card-2026-12-13.png)

## Descripción general

`dsh-observe` es un plugin de servicio en segundo plano (no registra herramientas de modelo, comandos slash ni slots de UI). Se suscribe en modo de solo lectura a los eventos de ciclo de vida `session/event`, `session/flush` y `session/disposed` de DeepSeek Harness y exporta trazas/métricas estándar OpenTelemetry y observaciones de Langfuse; desde `0.3.0`, también exporta registros saneados de evaluación Harbor (`harbor.eval.v1`) y SkillsBench (`skillsbench.v1`) en JSON/JSONL (`src/eval-export.ts`). La exportación está desactivada por defecto (`enabled: false`), por lo que nada sale del host hasta que la habilites explícitamente y configures un backend.

## Inicio rápido

### 1. Instalar el plugin

```sh
dsh plugin --profile <name> add dsh-observe
```

### 2. Habilitar y configurar un backend exportador

Ejemplo para OTLP/HTTP (Jaeger, Grafana Tempo o OpenTelemetry Collector local):

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: http://localhost:4318
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
```

O configura Langfuse (independiente o junto con OTLP):

```yaml
dsh-observe:
  enabled: true
  langfuse:
    baseUrl: https://cloud.langfuse.com
    publicKey: ${LANGFUSE_PUBLIC_KEY}
    secretKey: ${LANGFUSE_SECRET_KEY}
    traceName: "session {session} turn {turn}"
```

Reinicia el perfil objetivo y verifica que el componente muestre `Running` en **Plugins → Installed → Observe** en la DSH Web UI.

## Capacidades principales

- **Exportación estándar dual**: Soporte nativo para OTLP/HTTP JSON (`/v1/traces` y `/v1/metrics`) y la API de ingestión de Langfuse: ejecuta uno o ambos sin dependencias binarias nativas.
- **Jerarquía completa de spans y métricas**: Modela sesiones V4 (incluido `role: 'tool'`) como spans anidados `turn → step → tool / llm`, junto con métricas de tokens, ventana de contexto y costos según tabla `pricing` personalizada.
- **Saneamiento en tres capas previo a la exportación**: Redacta nombres de claves sensibles, limpia patrones secretos (`sk-`, `ghp_`, `AKIA`, tokens Bearer, claves privadas) y trunca campos sobredimensionados antes de encolar registros.
- **Agrupación asíncrona y búfer sin conexión acotado**: Agrupa registros de forma asíncrona fuera de la ruta crítica y guarda las exportaciones fallidas en un búfer local `storageDomain` (hasta `10000` registros por defecto, validados con Zod al leer) con reintentos de retroceso exponencial.
- **Control remoto opcional**: Al activar `remote.enabled`, expone el remoto Typert `observe` (`observe/status` y `observe/setEnabled`) para inspección y conmutación en tiempo de ejecución.

## Cómo funciona

![dsh-observe data flow from session/event through sanitization, batching, offline spool, and OTLP/Langfuse export](docs/assets/dsh-observe-flow-v5-light.svg)

1. El plugin escucha `session/event`, `session/flush` y `session/disposed`, agregando spans y contadores de métricas en memoria sin interceptar la ruta de ejecución del modelo ni de las herramientas.
2. Los registros completados pasan por saneamiento en tres capas y truncamiento de caracteres antes de entrar en la cola asíncrona por lotes (que vacía cada `5000 ms` o `256` registros por defecto).
3. Los fallos transitorios de exportación reintentan con retroceso exponencial (hasta `5` intentos por defecto); las interrupciones persistentes pasan al búfer local acotado `storageDomain` para reenvío periódico cuando el backend se recupere.

## Comandos, herramientas e interfaz

`dsh-observe` se ejecuta únicamente en segundo plano y **no** registra herramientas de modelo, comandos slash ni paneles de cliente. Su superficie principal en la UI es la página de detalle **Plugins → Installed → Observe** en DSH Web UI.

Cuando `remote.enabled: true` está configurado, expone los endpoints remotos opcionales `./typert`:

| Endpoint | Propósito |
|---|---|
| `observe/status` | Inspecciona estado activado actual, profundidad de cola, conteo en búfer sin conexión y estado de la última exportación |
| `observe/setEnabled` | Activa o desactiva la exportación de telemetría en tiempo de ejecución sin reiniciar el perfil |

## Configuración

La tabla siguiente cubre los 10 ajustes más comunes. Consulta [docs/configuration.md](docs/configuration.md) para las 48 claves y sus valores predeterminados.

| Clave | Tipo | Predeterminado | Descripción |
|---|---|---|---|
| `enabled` | `boolean` | `false` | Interruptor maestro para exportación de telemetría; opt-in por configuración |
| `otlp.endpoint` | `string` | — | Endpoint base OTLP/HTTP (`/v1/traces` y `/v1/metrics` se añaden automáticamente) |
| `otlp.serviceName` | `string` | `'deepseek-harness'` | Recurso OpenTelemetry `service.name` |
| `langfuse.baseUrl` | `string` | `'https://cloud.langfuse.com'` | URL base de la API de Langfuse |
| `langfuse.traceName` | `string` | `'session {session} turn {turn}'` | Plantilla de nombre de traza en Langfuse |
| `capture.llm` | `boolean` | `true` | Capturar spans de llamadas LLM |
| `llm.prompt` | `boolean` | `false` | Capturar prompts de entrada del LLM (desactivado por defecto) |
| `llm.reasoning` | `boolean` | `false` | Capturar trazas de razonamiento como `gen_ai.completion.reasoning` (desactivado por defecto) |
| `batch.maxBufferRecords` | `number` | `10000` | Máximo de registros retenidos en el búfer local sin conexión `storageDomain` |
| `remote.enabled` | `boolean` | `false` | Exponer endpoints remotos Typert opcionales bajo `observe` |

## Límites de seguridad, permisos y limitaciones conocidas

- **Opt-in por defecto**: `enabled` es `false` por defecto, y `llm.prompt`, `llm.completion`, `llm.reasoning` y `metadata.cwd` también son `false` por defecto para que el contenido de la conversación y las rutas locales nunca salgan sin intención.
- **Permisos declarados**: Requiere `network:outbound` (solo hacia tus endpoints OTLP/Langfuse configurados), `session:read`, `storage:write` (búfer sin conexión) y `native-code:none`. Consulta [PRIVACY.md](PRIVACY.md) y [SECURITY.md](SECURITY.md).
- **Alcance del saneamiento**: La redacción integrada apunta a claves API, tokens, claves privadas y nombres de campos sensibles; **no** detecta PII general en lenguaje natural (nombres, teléfonos, correos). Combínalo con `dsh-mask` para gobernanza de PII.
- **Cumplimiento de captura de razonamiento**: Activar `llm.reasoning` exporta `gen_ai.completion.reasoning`; verifica los términos del proveedor y las normas de cumplimiento de tu organización antes de habilitarlo.

## Compatibilidad

- **DeepSeek Harness**: `>=0.4.0-rc.1 <0.5.0-0` (formato de sesión V4 con `role: 'tool'`).
- **Node.js**: `>=24.9.0 <25 || >=26.13.1`.
- **Cordis / Schemastery**: `@deepseek-ai/cordis ^4.0.5-alpha.1 || ^4.2.0-alpha.3`, `@deepseek-ai/schemastery ^3.18.5 || ^3.20.0-alpha.3`.
- **JavaScript puro**: Cero complementos nativos; funciona en Linux, macOS y Windows.

## Extensiones y uso avanzado

- **Tablas de precios personalizadas**: Rellena `pricing` con tarifas por millón de tokens por modelo para calcular estimaciones locales de `metrics.cost` incluso en endpoints privados o autoalojados.
- **Reglas de redacción personalizadas**: Añade nombres de campos específicos de tu organización vía `sanitize.redactKeys` y expresiones regulares vía `sanitize.redactPatterns`; todas las reglas se ejecutan antes de encolar.
- **Reproducción resiliente sin conexión**: Las cargas en búfer guardadas en `storageDomain` se revalidan mediante Zod al leerse, omitiendo de forma segura entradas corruptas tras apagados inesperados.

## Preguntas frecuentes (FAQ)

**¿Por qué no veo trazas en Jaeger o Langfuse justo después de instalar?**
`enabled` es `false` por defecto. Configura `enabled: true`, define `otlp.endpoint` o credenciales de `langfuse` en tu perfil y reinicia el perfil.

**¿Por qué faltan los textos de prompt y completion en los spans exportados?**
Por privacidad, `llm.prompt`, `llm.completion` y `llm.reasoning` son `false` por defecto; solo se exportan tiempos, estructura de spans y métricas de tokens/costos hasta que los actives explícitamente.

**¿Qué pasa si mi backend OTLP o Langfuse queda temporalmente inaccesible?**
Los lotes fallidos reintentan con retroceso exponencial y luego pasan al búfer local acotado `storageDomain` (hasta `10000` registros por defecto) para reenvío automático cuando vuelva la conectividad.

## Ecosistema e interoperabilidad

- Combínalo con **[dsh-mask](https://github.com/PerryLink/dsh-mask)** para redactar PII en lenguaje natural antes de que la telemetría salga del host.
- Combínalo con **[dsh-fast](https://github.com/PerryLink/dsh-fast)**: `dsh-observe` exporta trazas y métricas a largo plazo a backends externos de observabilidad, mientras `dsh-fast` diagnostica localmente latencia en vivo, compactación y tasa de acierto de caché.
- Consulta [docs/family.md](docs/family.md) para el catálogo completo de 99 plugins DSH de PerryLink.

## Desarrollo y licencia

```sh
pnpm install
pnpm run check
pnpm run build
```

Consulta [CHANGELOG.md](CHANGELOG.md) para el historial de versiones y [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) para avisos de terceros. Licenciado bajo [Apache-2.0](LICENSE).

<!-- automd:footer -->
<!-- /automd:footer -->
