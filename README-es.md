<div align="center">

# dsh-observe

**Exportador de observabilidad en segundo plano OpenTelemetry (OTLP/HTTP) y Langfuse para DeepSeek Harness: saneamiento previo a la exportación, lotes asíncronos, spool sin conexión acotado y exportación de trayectorias**

Versión actual `v0.3.2` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `OTLP + Langfuse` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · **Español** · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<p align="center">
  <img src="docs/assets/dsh-observe-trace-waterfall.png" alt="Cascada real de trazas OTLP de dsh-observe" width="100%">
  <br><sub>Vista local de solo lectura del JSON real OTLP <code>/v1/traces</code>: métricas de tokens intactas, secretos en <code>[REDACTED]</code></sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-spool-replay.png" alt="Spool sin conexión y reenvío automático de dsh-observe" width="100%">
      <br><sub>Spool sin conexión real (6 registros / 5.6 KiB) vaciado al recuperar la red (<code>observe.spooled=6</code> → <code>observe.spool_flushed=6</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-eval-trajectory.png" alt="Trayectorias de evaluación Harbor y SkillsBench en JSONL" width="100%">
      <br><sub>Trayectorias reales saneadas Harbor (<code>harbor.eval.v1</code>) y SkillsBench (<code>skillsbench.v1</code>) en JSONL</sub>
    </td>
  </tr>
</table>

<!-- automd:compat -->
> Compatibilidad: DSH `>=0.4.0-rc.1 <0.5.0-0` (alineado con `0.4.1-alpha.1` y captura de eventos en modo PTC predeterminado) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Plugin comunitario, no afiliado a DeepSeek
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Descargas acumuladas en npm: **17,741** (2026-08-16 a 2026-12-21, estadísticas oficiales de npm)
<!-- /automd:npm-downloads -->

## Problema y posicionamiento

Las ejecuciones multi-turno de agentes abarcan decenas de llamadas LLM y herramientas, lo que dificulta diagnosticar picos de latencia o consumo de tokens solo con el historial de chat; al mismo tiempo, exportar sin filtros puede filtrar credenciales o bloquear la sesión. `dsh-observe` es un plugin puro de observabilidad en segundo plano (sin herramientas de modelo, comandos slash ni ranuras UI) que se suscribe en solo lectura a `session/event`, `session/flush` y `session/disposed` para emitir trazas/métricas OTLP/HTTP JSON, observaciones Langfuse y, desde `0.3.0`, trayectorias saneadas Harbor (`harbor.eval.v1`) y SkillsBench (`skillsbench.v1`).

- **Desactivado por defecto, activación explícita**: Se instala con `enabled: false` sin tráfico saliente hasta configurarlo; verifica el estado en **Plugins → Installed → Observe** en la Web UI.
- **Saneamiento de 3 capas antes de encolar**: Enmascara claves sensibles exactas (exceptuando `prompt_tokens`, `completion_tokens`, `total_tokens` y `tokenCount`), protege referencias circulares con `WeakSet` (`[Circular]`), limpia credenciales por regex y trunca cadenas largas.
- **Lotes no bloqueantes y spool sin conexión acotado**: Envía asíncronamente cada `5000 ms` o `256` registros; ante caídas almacena en `storageDomain` (límite de `10000` registros y `10 MiB`, validación Zod al reenviar) con reintento exponencial.

## Arquitectura y flujo de datos

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-observe-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-observe-flow-v5-light.svg">
  <img alt="Diagrama de captura, saneamiento, lotes y exportación OTLP/Langfuse de dsh-observe" src="docs/assets/dsh-observe-flow-v5-light.svg" width="100%">
</picture>

1. **Suscripción de solo lectura y saneamiento**: Escucha `session/event`, `session/flush` y `session/disposed`, convierte spans de turn/step/tool/LLM y métricas de tokens/coste, y aplica saneamiento de 3 capas antes de encolar.
2. **Lotes asíncronos y spool sin conexión**: Los lotes en memoria y el spool en `storageDomain` respetan `batch.maxBufferRecords` y el techo de 10 MiB para proteger disco y memoria.
3. **Exportación dual y control remoto opcional**: Envía en paralelo a OTLP/HTTP JSON (`/v1/traces`, `/v1/metrics`) y/o Langfuse Ingestion API, exporta trayectorias con `src/eval-export.ts` y expone Typert `observe/status` / `observe/setEnabled` si `remote.enabled: true`.

## Inicio rápido en 3 minutos

### 1. Instalar el plugin

```bash
dsh plugin --profile <name> add dsh-observe
```

### 2. Activar y configurar un destino

El plugin parte desactivado (`enabled: false`). Actívalo explícitamente e indica un destino OTLP y/o Langfuse en tu perfil:

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: <otlp-endpoint> # p. ej. OpenTelemetry Collector local en puerto 4318
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
  langfuse:
    baseUrl: <langfuse-base-url> # p. ej. cloud.langfuse.com o instancia propia
    traceName: "session {session} turn {turn}"
```

### 3. Verificar estado

Reinicia el perfil y comprueba `Running` en **Plugins → Installed → Observe** en la Web UI; con `remote.enabled: true`, usa Typert `observe/status` para consultar la cola en vivo.

## Configuración

| Clave | Predeterminado | Descripción |
| --- | --- | --- |
| `enabled` | `false` | Interruptor principal; desactivado por defecto hasta fijarlo en `true`. |
| `otlp.endpoint` | `—` | Dirección base OTLP/HTTP (envía a `/v1/traces` y `/v1/metrics`). |
| `otlp.serviceName` | `deepseek-harness` | Atributo `service.name` reportado a OTLP. |
| `langfuse.baseUrl` | Valor nube Langfuse | Dirección base de Langfuse Ingestion API (nube o autoalojado). |
| `langfuse.traceName` | `session {session} turn {turn}` | Plantilla de nombre para trazas de Langfuse. |
| `capture.llm` | `true` | Captura spans LLM, recuentos de tokens y métricas estimadas de coste. |
| `llm.prompt` | `false` | Incluye texto de prompt saneado en observaciones LLM (desactivado por defecto). |
| `llm.reasoning` | `false` | Captura contenido de razonamiento del modelo (desactivado por defecto). |
| `batch.maxBufferRecords` | `10000` | Máximo de registros en el spool sin conexión (expulsión FIFO junto al tope de 10 MiB). |
| `remote.enabled` | `false` | Expone acciones remotas Typert `observe` (`observe/status`, `observe/setEnabled`). |

## Privacidad, fiabilidad y exportación de evaluación

- **Privacidad por defecto**: `llm.prompt` y `llm.reasoning` son `false` por defecto; incluso al activarlos se aplica el saneamiento completo de 3 capas.
- **Sin bloqueo en la sesión**: Toda entrega HTTP es asíncrona con retroceso exponencial; los fallos de destino nunca lanzan errores a la sesión activa.
- **Exportación de evaluación (`0.3.0`)**: `src/eval-export.ts` genera trayectorias JSON/JSONL saneadas para Harbor (`harbor.eval.v1`) y SkillsBench (`skillsbench.v1`).

## Lecturas adicionales y licencia

- Seguridad y privacidad: [SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- Cambios: [CHANGELOG.md](CHANGELOG.md)
- Licencia: Distribuido bajo [Apache License 2.0](LICENSE).
