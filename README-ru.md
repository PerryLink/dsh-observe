<div align="center">

# dsh-observe

**Фоновый экспортёр наблюдаемости OpenTelemetry (OTLP/HTTP) и Langfuse для DeepSeek Harness: очистка данных до экспорта, асинхронные батчи, ограниченный офлайн-спул и экспорт траекторий оценки**

Текущая версия `v0.3.2` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `OTLP + Langfuse` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · **Русский**

</div>

<p align="center">
  <img src="docs/assets/dsh-observe-trace-waterfall.png" alt="Реальная диаграмма OTLP-трейсов dsh-observe" width="100%">
  <br><sub>Локальный просмотр реального OTLP <code>/v1/traces</code> JSON: счётчики токенов сохранены, секреты скрыты как <code>[REDACTED]</code></sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-spool-replay.png" alt="Офлайн-буфер Spool и автоматическая доотправка dsh-observe" width="100%">
      <br><sub>Реальный офлайн-Spool (6 записей / 5.6 KiB) с очисткой при восстановлении (<code>observe.spooled=6</code> → <code>observe.spool_flushed=6</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-eval-trajectory.png" alt="Экспорт траекторий оценки Harbor и SkillsBench в JSONL" width="100%">
      <br><sub>Реальные очищенные траектории Harbor (<code>harbor.eval.v1</code>) и SkillsBench (<code>skillsbench.v1</code>) в JSONL</sub>
    </td>
  </tr>
</table>

<!-- automd:compat -->
> Совместимость: DSH `>=0.4.0-rc.1 <0.5.0-0` (согласовано с `0.4.1-alpha.1` и сбором событий сессии в режиме PTC по умолчанию) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Плагин сообщества, не связан с DeepSeek
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Суммарные загрузки npm: **17,741** (2026-08-16 — 2026-12-21, официальная статистика npm)
<!-- /automd:npm-downloads -->

## Проблема и позиционирование

Многоходовые запуски агентов включают десятки вызовов LLM и инструментов, поэтому причины скачков задержки или расхода токенов трудно определить по одному чату; в то же время нефильтрованный экспорт несёт риск утечки секретов и задержек. `dsh-observe` — чистый фоновый плагин наблюдаемости (без инструментов модели, слэш-команд и UI-слотов), который в режиме чтения подписывается на `session/event`, `session/flush` и `session/disposed` и отправляет OTLP/HTTP JSON traces/metrics, наблюдения Langfuse, а с `0.3.0` — очищенные траектории Harbor (`harbor.eval.v1`) и SkillsBench (`skillsbench.v1`).

- **Выключен по умолчанию, явное включение**: После установки `enabled: false` и нулевой исходящий трафик; статус виден в Web UI в **Plugins → Installed → Observe**.
- **3-уровневая очистка до постановки в очередь**: Точное скрытие чувствительных ключей (исключая `prompt_tokens`, `completion_tokens`, `total_tokens`, `tokenCount`), защита от циклов `WeakSet` (`[Circular]`), очистка секретов по regex и обрезка строк.
- **Неблокирующие батчи и ограниченный офлайн-спул**: Асинхронная отправка каждые `5000 мс` или `256` записей; при сбоях буферизация в `storageDomain` (до `10000` записей и `10 МиБ`, проверка Zod при повторе) с экспоненциальной задержкой.

## Архитектура и поток данных

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-observe-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-observe-flow-v5-light.svg">
  <img alt="Схема сбора событий, очистки, батчинга и экспорта OTLP/Langfuse в dsh-observe" src="docs/assets/dsh-observe-flow-v5-light.svg" width="100%">
</picture>

1. **Подписка только на чтение и очистка**: Слушает `session/event`, `session/flush` и `session/disposed`, формирует спаны turn/step/tool/LLM и метрики токенов/стоимости, прогоняя их через 3-уровневую очистку до очереди.
2. **Асинхронные батчи и офлайн-спул**: Батчи в памяти и спул `storageDomain` ограничены `batch.maxBufferRecords` и порогом 10 МиБ, защищая диск и ОЗУ при длительных сбоях.
3. **Двойной экспорт и опциональное удалённое управление**: Параллельно отправляет в OTLP/HTTP JSON (`/v1/traces`, `/v1/metrics`) и/или Langfuse Ingestion API, поддерживает экспорт траекторий (`src/eval-export.ts`) и Typert `observe/status` / `observe/setEnabled` при `remote.enabled: true`.

## Быстрый старт за 3 минуты

### 1. Установите плагин

```bash
dsh plugin --profile <name> add dsh-observe
```

### 2. Включите и настройте бэкенд

По умолчанию плагин выключен (`enabled: false`). Явно включите его и задайте адреса OTLP и/или Langfuse в профиле:

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: <otlp-endpoint> # напр., локальный OpenTelemetry Collector на порту 4318
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
  langfuse:
    baseUrl: <langfuse-base-url> # напр., cloud.langfuse.com или свой инстанс
    traceName: "session {session} turn {turn}"
```

### 3. Проверьте готовность

Перезапустите профиль и убедитесь, что в Web UI **Plugins → Installed → Observe** указано `Running`; при `remote.enabled: true` проверяйте очередь через Typert `observe/status`.

## Конфигурация

| Ключ | По умолчанию | Описание |
| --- | --- | --- |
| `enabled` | `false` | Главный выключатель; выключен по умолчанию до явного `true`. |
| `otlp.endpoint` | `—` | Базовый адрес OTLP/HTTP (отправка на `/v1/traces` и `/v1/metrics`). |
| `otlp.serviceName` | `deepseek-harness` | Атрибут ресурса OTLP `service.name`. |
| `langfuse.baseUrl` | Значение облака Langfuse | Базовый адрес Langfuse Ingestion API (облако или self-hosted). |
| `langfuse.traceName` | `session {session} turn {turn}` | Шаблон имени трейсов Langfuse. |
| `capture.llm` | `true` | Собирает спаны вызовов LLM, счётчики токенов и оценку стоимости. |
| `llm.prompt` | `false` | Включает очищенный текст промпта в наблюдения LLM (выключено по умолчанию). |
| `llm.reasoning` | `false` | Собирает содержимое рассуждений модели (выключено по умолчанию). |
| `batch.maxBufferRecords` | `10000` | Максимум записей в офлайн-спуле (вытеснение FIFO + лимит 10 МиБ). |
| `remote.enabled` | `false` | Включает удалённое управление Typert `observe` (`observe/status`, `observe/setEnabled`). |

## Приватность, надёжность и экспорт оценок

- **Приватность по умолчанию**: `llm.prompt` и `llm.reasoning` выключены по умолчанию; даже при включении действует полная 3-уровневая очистка.
- **Без блокировки сессий**: Вся HTTP-отправка асинхронна с экспоненциальным backoff; сбои бэкенда не пробрасывают исключения в активную сессию.
- **Экспорт траекторий оценки (`0.3.0`)**: `src/eval-export.ts` выгружает очищенные JSON/JSONL-траектории Harbor (`harbor.eval.v1`) и SkillsBench (`skillsbench.v1`).

## Дополнительные материалы и лицензия

- Безопасность и приватность: [SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- История изменений: [CHANGELOG.md](CHANGELOG.md)
- Лицензия: Распространяется под [Apache License 2.0](LICENSE).
