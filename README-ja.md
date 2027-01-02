<div align="center">

# dsh-observe

**DeepSeek Harness 向けのバックグラウンド OpenTelemetry（OTLP/HTTP）& Langfuse 可観測性エクスポーター：送信前自動サニタイズ・非同期バッチ処理・有界オフラインスプール・評価軌跡エクスポート**

現在のバージョン `v0.3.2` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `OTLP + Langfuse` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · **日本語** · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<p align="center">
  <img src="docs/assets/dsh-observe-trace-waterfall.png" alt="dsh-observe 実測 OTLP Trace ウォーターフォール" width="100%">
  <br><sub>実測 OTLP <code>/v1/traces</code> JSON のローカル読み取り専用ビュー：トークン数は保持、機密キーは <code>[REDACTED]</code></sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-spool-replay.png" alt="dsh-observe オフライン Spool 保存と自動リプレイ" width="100%">
      <br><sub>オフライン Spool（6 件 / 5.6 KiB）から復旧後の自動リプレイ完了（<code>observe.spooled=6</code> → <code>observe.spool_flushed=6</code>）</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-eval-trajectory.png" alt="dsh-observe Harbor / SkillsBench 評価軌跡 JSONL 出力" width="100%">
      <br><sub>マスク済み Harbor（<code>harbor.eval.v1</code>）および SkillsBench（<code>skillsbench.v1</code>）JSONL 評価軌跡</sub>
    </td>
  </tr>
</table>

<!-- automd:compat -->
> 互換性: DSH `>=0.4.0-rc.1 <0.5.0-0`（`0.4.1-alpha.1` および標準 PTC モードのセッションイベント収集に対応） · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · コミュニティプラグイン（DeepSeek 公式とは無関係）
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> npm 累計ダウンロード数: **17,741**（2026-08-16〜2026-12-21、npm 公式統計）
<!-- /automd:npm-downloads -->

## 課題と位置づけ

マルチターンのエージェント実行は多数の LLM 呼び出しとツール連携にまたがるため、遅延やトークン急増の原因を会話ログだけから特定するのは困難です。一方で無防備な外部送信は認証情報の漏洩や実行遅延を招きます。`dsh-observe` は DeepSeek Harness 向けの純バックグラウンド可観測性プラグイン（モデルツール・スラッシュコマンド・UI スロットなし）で、`session/event`・`session/flush`・`session/disposed` を読み取り専用購読し、OTLP/HTTP JSON traces/metrics、Langfuse observations、および `0.3.0` 追加のサニタイズ済み Harbor（`harbor.eval.v1`）/ SkillsBench（`skillsbench.v1`）評価軌跡へ変換します。

- **既定で無効・オプトイン送信**：インストール直後は `enabled: false` で外部通信ゼロ。有効化後は Web UI の **Plugins → Installed → Observe** で稼働状態を確認できます。
- **キュー投入前の 3 層サニタイズ**：厳密な機密キー遮蔽（`prompt_tokens` / `completion_tokens` / `total_tokens` / `tokenCount` は除外）、`WeakSet` 循環参照保護（`[Circular]`）、認証情報正規表現マスク、文字数切り詰めを投入前に実施します。
- **非ブロッキングバッチと有界オフラインスプール**：既定で `5000 ms` または `256` 件ごとに非同期送信。障害時は `storageDomain` オフラインスプール（上限 `10000` 件・`10 MiB` バイト制限、再生時 Zod 検証）へ退避し指数バックオフで再試行します。

## アーキテクチャとデータフロー

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-observe-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-observe-flow-v5-light.svg">
  <img alt="dsh-observe のイベント収集・サニタイズ・バッチ処理・OTLP/Langfuse 送信構成図" src="docs/assets/dsh-observe-flow-v5-light.svg" width="100%">
</picture>

1. **読み取り専用購読とサニタイズ**：`session/event`・`session/flush`・`session/disposed` から turn / step / tool / LLM スパンとトークン・コスト指標を構築し、投入前に 3 層サニタイズを実行します。
2. **非同期バッチとオフラインスプール**：メモリバッチと `storageDomain` スプールは `batch.maxBufferRecords` と 10 MiB 上限で管理され、長期障害でもリソースを圧迫しません。
3. **デュアルスタック送信と任意リモート制御**：OTLP/HTTP JSON（`/v1/traces`、`/v1/metrics`）と Langfuse Ingestion API へ並行送信し、`src/eval-export.ts` による評価軌跡エクスポートにも対応。`remote.enabled: true` で Typert `observe/status` / `observe/setEnabled` を公開します。

## 3 分クイックスタート

### 1. プラグインをインストール

```bash
dsh plugin --profile <name> add dsh-observe
```

### 2. 明示的に有効化して送信先を設定

既定では無効（`enabled: false`）です。対象プロファイルで `enabled: true` と OTLP または Langfuse の送信先を指定します。

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: <otlp-endpoint> # 例: ローカル OpenTelemetry Collector ポート 4318
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
  langfuse:
    baseUrl: <langfuse-base-url> # 例: cloud.langfuse.com またはセルフホスト環境
    traceName: "session {session} turn {turn}"
```

### 3. 稼働状態を確認

プロファイル再起動後、Web UI の **Plugins → Installed → Observe** が `Running` であることを確認します。`remote.enabled: true` なら Typert `observe/status` でキュー深度を参照できます。

## 設定と構成

| キー | デフォルト | 説明 |
| --- | --- | --- |
| `enabled` | `false` | 全体スイッチ。既定は無効で、`true` 指定時のみ収集・送信します。 |
| `otlp.endpoint` | `—` | OTLP/HTTP ベースアドレス（`/v1/traces`・`/v1/metrics` へ送信）。 |
| `otlp.serviceName` | `deepseek-harness` | OTLP リソース属性 `service.name`。 |
| `langfuse.baseUrl` | Langfuse クラウド既定値 | Langfuse Ingestion API ベースアドレス（クラウド／セルフホスト）。 |
| `langfuse.traceName` | `session {session} turn {turn}` | Langfuse Trace 名テンプレート。 |
| `capture.llm` | `true` | LLM 呼び出しスパン、トークン数、推定コスト指標を収集します。 |
| `llm.prompt` | `false` | サニタイズ済みプロンプト本文を含めるか（既定オフ）。 |
| `llm.reasoning` | `false` | モデルの推論（reasoning）内容を含めるか（既定オフ）。 |
| `batch.maxBufferRecords` | `10000` | オフラインスプールの最大保持件数（10 MiB 上限と併用し FIFO 破棄）。 |
| `remote.enabled` | `false` | Typert リモート `observe`（`observe/status`、`observe/setEnabled`）を有効化します。 |

## プライバシー・信頼性・評価エクスポート

- **既定で最小限のデータ送信**：`llm.prompt` と `llm.reasoning` は既定で `false`。本文収集を有効にしても 3 層サニタイズが常に適用されます。
- **セッション本線を阻害しない設計**：すべての送信は指数バックオフ付きの非同期処理で実行され、バックエンド障害時もセッションへ例外を投げません。
- **評価軌跡エクスポート（`0.3.0`）**：`src/eval-export.ts` によりサニタイズ済み Harbor（`harbor.eval.v1`）と SkillsBench（`skillsbench.v1`）JSON/JSONL を出力できます。

## 関連ドキュメントとライセンス

- セキュリティとプライバシー：[SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- 変更履歴：[CHANGELOG.md](CHANGELOG.md)
- ライセンス：[Apache License 2.0](LICENSE) の下で公開されています。
