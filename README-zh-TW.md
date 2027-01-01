<div align="center">

# dsh-observe

**面向 DeepSeek Harness 的 OpenTelemetry（OTLP/HTTP）與 Langfuse 背景可觀測性匯出器：匯出前自動脫敏、非同步批次處理、有界離線緩衝與評測軌跡匯出**

目前版本 `v0.3.1` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `OTLP + Langfuse` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · **繁體中文** · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<p align="center">
  <img src="docs/assets/dsh-observe-trace-waterfall.png" alt="dsh-observe 真實 OTLP Trace 瀑布圖（保留 token 計數並脫敏敏感鍵）" width="100%">
  <br><sub>真實採集的 OTLP <code>/v1/traces</code> JSON 本地唯讀瀑布視圖：保留 <code>prompt_tokens</code>/<code>completion_tokens</code>，敏感鍵已脫敏為 <code>[REDACTED]</code></sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-spool-replay.png" alt="dsh-observe 離線 Spool 落盤與自動重放清空" width="100%">
      <br><sub>真實斷網 Spool 落盤（6 條 / 5.6 KiB）與恢復後自動重放清空（<code>observe.spooled=6</code> → <code>observe.spool_flushed=6</code>）</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-eval-trajectory.png" alt="dsh-observe Harbor 與 SkillsBench 脫敏評測軌跡匯出" width="100%">
      <br><sub>真實匯出脫敏後的 Harbor（<code>harbor.eval.v1</code>）與 SkillsBench（<code>skillsbench.v1</code>）JSONL 評測軌跡</sub>
    </td>
  </tr>
</table>

<!-- automd:compat -->
> 相容性：DSH `>=0.4.0-rc.1 <0.5.0-0`（已對齊 `0.4.1-alpha.1` 與 PTC 預設模式會話事件採集） · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · 社群外掛，與 DeepSeek 官方無關
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> npm 累計下載量：**17,741**（2026-08-16 至 2026-12-21，npm 官方口徑）
<!-- /automd:npm-downloads -->

## 痛點與定位

多輪 Agent 執行常橫跨數十次模型呼叫與工具互動，一旦發生延遲飆升、Token 暴增或工具錯誤，僅靠對話紀錄很難定位根因；但若直接全量外發，又容易外洩金鑰或拖慢主流程。`dsh-observe` 是面向 DeepSeek Harness 的純背景可觀測性外掛（不註冊模型工具、不佔用斜線指令、不插入前端插槽），唯讀訂閱 `session/event`、`session/flush` 與 `session/disposed`，轉譯輸出標準 OTLP/HTTP JSON traces/metrics、Langfuse observations，以及 `0.3.0` 新增的脫敏 Harbor（`harbor.eval.v1`）與 SkillsBench（`skillsbench.v1`）評測軌跡。

- **預設靜默關閉，按需啟用**：安裝後 `enabled: false`，不會發送任何外部請求；重新啟動後可在 Web UI 的 **Plugins → Installed → Observe** 確認狀態。
- **入隊前 3 層脫敏防線**：精確敏感鍵遮罩（豁免 `prompt_tokens` / `completion_tokens` / `total_tokens` / `tokenCount`）、`WeakSet` 循環參照保護（`[Circular]`）、憑證正規表達式清洗與字元截斷。
- **非阻塞批次處理與有界離線緩衝**：預設每 `5000 ms` 或滿 `256` 筆非同步送出；斷網時寫入 `storageDomain` 離線佇列（上限 `10000` 筆與 `10 MiB` 位元組驅逐，重播前經 Zod 驗證）並採指數退避重試。

## 架構與資料流

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-observe-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-observe-flow-v5-light.svg">
  <img alt="dsh-observe 會話事件採集、脫敏、批次處理與 OTLP/Langfuse 匯出架構圖" src="docs/assets/dsh-observe-flow-v5-light.svg" width="100%">
</picture>

1. **唯讀事件訂閱與脫敏**：背景監聽 `session/event`、`session/flush` 與 `session/disposed`，將 turn / step / tool / LLM 呼叫與 Token 成本轉為結構化紀錄，並在入隊前完成 3 層脫敏。
2. **非同步批次與離線 Spool**：紀錄進入記憶體批次與 `storageDomain` 離線緩衝，受 `batch.maxBufferRecords` 與 10 MiB 上限約束，避免斷網耗盡磁碟或記憶體。
3. **雙棧匯出與可選遠端狀態**：非同步推送至 OTLP/HTTP JSON（`/v1/traces`、`/v1/metrics`）與/或 Langfuse Ingestion API，支援 `src/eval-export.ts` 匯出脫敏評測軌跡；啟用 `remote.enabled: true` 後提供 Typert `observe/status` 與 `observe/setEnabled`。

## 3 分鐘上手

### 1. 安裝外掛

```bash
dsh plugin --profile <name> add dsh-observe
```

### 2. 顯式啟用並設定匯出目標

外掛預設關閉（`enabled: false`）。在目標 profile 中顯式啟用並填寫 OTLP 或 Langfuse 端點：

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: <otlp-endpoint> # 例如本機 OpenTelemetry Collector 4318 連接埠
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
  langfuse:
    baseUrl: <langfuse-base-url> # 例如 cloud.langfuse.com 或自建實例位址
    traceName: "session {session} turn {turn}"
```

### 3. 驗證就緒狀態

重新啟動 profile 後於 Web UI 的 **Plugins → Installed → Observe** 確認為 `Running`；啟用 `remote.enabled: true` 時可透過 Typert `observe/status` 查詢即時佇列深度。

## 設定

| 設定項 | 預設值 | 說明 |
| --- | --- | --- |
| `enabled` | `false` | 全域總開關；預設關閉，顯式設為 `true` 後才開始採集與外發。 |
| `otlp.endpoint` | `—` | OTLP/HTTP 接收端基底位址（自動對應 `/v1/traces` 與 `/v1/metrics`）。 |
| `otlp.serviceName` | `deepseek-harness` | 上報至 OTLP 資源的 `service.name` 識別名稱。 |
| `langfuse.baseUrl` | Langfuse 雲端預設值 | Langfuse Ingestion API 基底位址，支援雲端或自建實例。 |
| `langfuse.traceName` | `session {session} turn {turn}` | Langfuse Trace 名稱範本。 |
| `capture.llm` | `true` | 是否採集 LLM 呼叫 span、Token 用量與估算成本指標。 |
| `llm.prompt` | `false` | 是否隨 LLM 觀測附帶脫敏後的 prompt 文本（預設關閉）。 |
| `llm.reasoning` | `false` | 是否採集模型推理（reasoning）內容（預設關閉）。 |
| `batch.maxBufferRecords` | `10000` | 離線 spool 佇列最大筆數，超限時依 FIFO 驅逐並受 10 MiB 上限約束。 |
| `remote.enabled` | `false` | 是否啟用 Typert 遠端 `observe` 控制面（`observe/status`、`observe/setEnabled`）。 |

## 隱私、可靠性與評測匯出

- **預設最小化隱私暴露**：`llm.prompt` 與 `llm.reasoning` 預設皆為 `false`，僅上報結構化中繼資料、耗時與 Token 指標；啟用文本採集時仍強制經過 3 層脫敏。
- **不阻塞會話主流程**：所有網路外發皆非同步執行並附指數退避重試；後端不可達時落盤有界離線緩衝，不影響使用中會話。
- **評測軌跡匯出（`0.3.0`）**：內建 `src/eval-export.ts`，支援匯出已脫敏的 Harbor（`harbor.eval.v1`）與 SkillsBench（`skillsbench.v1`）JSON/JSONL 軌跡。

## 延伸閱讀與授權條款

- 安全與隱私聲明：[SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- 變更日誌：[CHANGELOG.md](CHANGELOG.md)
- 授權條款：本專案依據 [Apache License 2.0](LICENSE) 開源。
