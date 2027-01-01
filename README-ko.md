<div align="center">

# dsh-observe

**DeepSeek Harness를 위한 백그라운드 OpenTelemetry(OTLP/HTTP) 및 Langfuse 관측성 익스포터: 내보내기 전 자동 마스킹, 비동기 배치, 경계 오프라인 스풀 및 평가 궤적 내보내기**

현재 버전 `v0.3.1` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `OTLP + Langfuse` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · **한국어** · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<p align="center">
  <img src="docs/assets/dsh-observe-trace-waterfall.png" alt="dsh-observe 실제 OTLP Trace 워터폴 뷰" width="100%">
  <br><sub>실제 수집된 OTLP <code>/v1/traces</code> JSON 읽기 전용 워터폴 뷰: 토큰 지표 유지, 민감 키 <code>[REDACTED]</code></sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-spool-replay.png" alt="dsh-observe 오프라인 Spool 저장 및 자동 재전송" width="100%">
      <br><sub>오프라인 Spool(6건 / 5.6 KiB) 복구 후 자동 재전송 완료(<code>observe.spooled=6</code> → <code>observe.spool_flushed=6</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-eval-trajectory.png" alt="dsh-observe Harbor 및 SkillsBench 평가 궤적 JSONL" width="100%">
      <br><sub>마스킹된 Harbor(<code>harbor.eval.v1</code>) 및 SkillsBench(<code>skillsbench.v1</code>) JSONL 평가 궤적</sub>
    </td>
  </tr>
</table>

<!-- automd:compat -->
> 호환성: DSH `>=0.4.0-rc.1 <0.5.0-0`(`0.4.1-alpha.1` 및 기본 PTC 모드 세션 이벤트 수집 정렬) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · 커뮤니티 플러그인(DeepSeek 공식과 무관)
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> npm 누적 다운로드: **17,741**(2026-08-16 ~ 2026-12-21, npm 공식 통계)
<!-- /automd:npm-downloads -->

## 문제와 포지셔닝

멀티턴 에이전트 실행은 수십 번의 LLM 호출과 도구 상호작용을 거치므로 지연 급증이나 토큰 폭증의 원인을 대화 로그만으로 파악하기 어렵습니다. 반대로 여과 없이 원격 전송하면 자격 증명 유출이나 세션 지연 위험이 생깁니다. `dsh-observe`는 DeepSeek Harness용 순수 백그라운드 관측성 플러그인(모델 도구·슬래시 명령·UI 슬롯 없음)으로 `session/event`, `session/flush`, `session/disposed`를 읽기 전용 구독하여 표준 OTLP/HTTP JSON traces/metrics, Langfuse observations 및 `0.3.0`의 마스킹된 Harbor(`harbor.eval.v1`)/SkillsBench(`skillsbench.v1`) 평가 궤적을 내보냅니다.

- **기본 비활성화, 명시적 옵트인**: 설치 후 `enabled: false` 상태로 외부 요청이 전혀 없으며, 활성화 후 Web UI **Plugins → Installed → Observe**에서 상태를 확인할 수 있습니다.
- **큐 진입 전 3단계 마스킹**: 민감 키 정확 마스킹(`prompt_tokens`, `completion_tokens`, `total_tokens`, `tokenCount` 예외), `WeakSet` 순환 참조 보호(`[Circular]`), 자격 증명 정규식 정제 및 길이 제한을 큐 삽입 전에 수행합니다.
- **논블로킹 배치와 경계 오프라인 스풀**: 기본 `5000 ms` 또는 `256`건마다 비동기 플러시하며, 장애 시 `storageDomain` 오프라인 스풀(`10000`건 및 `10 MiB` 상한, 재전송 시 Zod 검증)에 저장하고 지수 백오프로 재시도합니다.

## 아키텍처와 데이터 흐름

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-observe-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-observe-flow-v5-light.svg">
  <img alt="dsh-observe 세션 이벤트 수집, 마스킹, 배치 및 OTLP/Langfuse 내보내기 다이어그램" src="docs/assets/dsh-observe-flow-v5-light.svg" width="100%">
</picture>

1. **읽기 전용 구독 및 마스킹**: `session/event`, `session/flush`, `session/disposed`를 구독해 turn/step/tool/LLM 스팬과 토큰·비용 지표를 구성하고 큐 진입 전 3단계 마스킹을 적용합니다.
2. **비동기 배치 및 오프라인 스풀**: 메모리 배치와 `storageDomain` 오프라인 스풀은 `batch.maxBufferRecords`와 10 MiB 상한 내에서 동작해 장시간 단절에도 리소스를 보호합니다.
3. **듀얼 스택 내보내기 및 원격 제어**: OTLP/HTTP JSON(`/v1/traces`, `/v1/metrics`) 및 Langfuse Ingestion API로 병렬 전송하고 `src/eval-export.ts` 평가 궤적 출력을 지원합니다. `remote.enabled: true` 시 Typert `observe/status`·`observe/setEnabled`를 제공합니다.

## 3분 빠른 시작

### 1. 플러그인 설치

```bash
dsh plugin --profile <name> add dsh-observe
```

### 2. 명시적 활성화 및 백엔드 설정

기본값은 비활성화(`enabled: false`)입니다. 대상 프로필에서 `enabled: true`와 OTLP 또는 Langfuse 엔드포인트를 지정하세요.

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: <otlp-endpoint> # 예: 로컬 OpenTelemetry Collector 4318 포트
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
  langfuse:
    baseUrl: <langfuse-base-url> # 예: cloud.langfuse.com 또는 자체 호스팅 주소
    traceName: "session {session} turn {turn}"
```

### 3. 준비 상태 확인

프로필 재시작 후 Web UI **Plugins → Installed → Observe**에서 `Running`을 확인하세요. `remote.enabled: true`인 경우 Typert `observe/status`로 실시간 큐 깊이를 조회할 수 있습니다.

## 설정

| 키 | 기본값 | 설명 |
| --- | --- | --- |
| `enabled` | `false` | 전역 스위치. 기본 비활성화이며 `true` 설정 시에만 수집·전송합니다. |
| `otlp.endpoint` | `—` | OTLP/HTTP 기본 엔드포인트(`/v1/traces`, `/v1/metrics`로 전송). |
| `otlp.serviceName` | `deepseek-harness` | OTLP 리소스 속성 `service.name`. |
| `langfuse.baseUrl` | Langfuse 클라우드 기본값 | Langfuse Ingestion API 기본 주소(클라우드 또는 자체 호스팅). |
| `langfuse.traceName` | `session {session} turn {turn}` | Langfuse Trace 이름 템플릿. |
| `capture.llm` | `true` | LLM 호출 스팬, 토큰 수량 및 추정 비용 지표 수집 여부. |
| `llm.prompt` | `false` | 마스킹된 프롬프트 본문 포함 여부(기본 꺼짐). |
| `llm.reasoning` | `false` | 모델 추론(reasoning) 내용 수집 여부(기본 꺼짐). |
| `batch.maxBufferRecords` | `10000` | 오프라인 스풀 최대 레코드 수(10 MiB 상한과 함께 FIFO 제거). |
| `remote.enabled` | `false` | Typert 원격 `observe` 제어(`observe/status`, `observe/setEnabled`) 활성화 여부. |

## 개인정보, 안정성 및 평가 내보내기

- **기본 프라이버시 최소화**: `llm.prompt`와 `llm.reasoning`은 기본 `false`로 구조화된 메타데이터와 토큰 지표만 내보내며, 본문 수집을 켜더라도 3단계 마스킹이 강제됩니다.
- **세션 주 경로 비차단**: 모든 네트워크 전송은 지수 백오프 재시도와 함께 비동기로 처리되며, 백엔드 장애 시에도 세션에 예외를 전파하지 않습니다.
- **평가 궤적 내보내기(`0.3.0`)**: `src/eval-export.ts`로 마스킹된 Harbor(`harbor.eval.v1`) 및 SkillsBench(`skillsbench.v1`) JSON/JSONL 궤적을 출력할 수 있습니다.

## 추가 문서 및 라이선스

- 보안 및 개인정보: [SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- 변경 이력: [CHANGELOG.md](CHANGELOG.md)
- 라이선스: [Apache License 2.0](LICENSE)에 따라 배포됩니다.
