<div align="center">

# dsh-observe

**DeepSeek Harness के लिए बैकग्राउंड OpenTelemetry (OTLP/HTTP) और Langfuse ऑब्ज़र्वेबिलिटी एक्सपोर्टर: एक्सपोर्ट-पूर्व सैनिटाइज़ेशन, असिंक बैचिंग, सीमित ऑफ़लाइन स्पूल और इवाल ट्रैजेक्टरी एक्सपोर्ट**

वर्तमान संस्करण `v0.3.2` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `OTLP + Langfuse` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · **हिन्दी** · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<p align="center">
  <img src="docs/assets/dsh-observe-trace-waterfall.png" alt="dsh-observe वास्तविक OTLP ट्रेस वॉटरफ़ॉल दृश्य" width="100%">
  <br><sub>वास्तविक OTLP <code>/v1/traces</code> JSON का रीड-ओनली वॉटरफ़ॉल दृश्य: टोकन गणना सुरक्षित, संवेदनशील कुंजियाँ <code>[REDACTED]</code></sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-spool-replay.png" alt="dsh-observe ऑफ़लाइन स्पूल और स्वचालित रीप्ले" width="100%">
      <br><sub>ऑफ़लाइन स्पूल (6 रिकॉर्ड / 5.6 KiB) से रिकवरी पर स्वचालित रीप्ले (<code>observe.spooled=6</code> → <code>observe.spool_flushed=6</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/dsh-observe-eval-trajectory.png" alt="dsh-observe Harbor और SkillsBench मूल्यांकन JSONL निर्यात" width="100%">
      <br><sub>सैनिटाइज़्ड Harbor (<code>harbor.eval.v1</code>) व SkillsBench (<code>skillsbench.v1</code>) JSONL मूल्यांकन ट्रेजेक्टरी</sub>
    </td>
  </tr>
</table>

<!-- automd:compat -->
> संगतता: DSH `>=0.4.0-rc.1 <0.5.0-0` (`0.4.1-alpha.1` और डिफ़ॉल्ट PTC मोड सेशन इवेंट कैप्चर के अनुरूप) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · सामुदायिक प्लगइन, DeepSeek से संबद्ध नहीं
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> कुल npm डाउनलोड: **17,741** (2026-08-16 से 2026-12-21, आधिकारिक npm आँकड़े)
<!-- /automd:npm-downloads -->

## समस्या और उद्देश्य

मल्टी-टर्न एजेंट रन दर्जनों LLM कॉल और टूल इंटरैक्शन में फैले होते हैं, जिससे केवल चैट लॉग देखकर लेटेंसी स्पाइक या टोकन वृद्धि का कारण पहचानना कठिन होता है; वहीं बिना छानबीन के डेटा भेजने से क्रेडेंशियल लीक या सेशन धीमा होने का खतरा रहता है। `dsh-observe` DeepSeek Harness के लिए शुद्ध बैकग्राउंड ऑब्ज़र्वेबिलिटी प्लगइन है (कोई मॉडल टूल, स्लैश कमांड या UI स्लॉट नहीं) जो `session/event`, `session/flush` और `session/disposed` को रीड-ओनली सब्सक्राइब कर OTLP/HTTP JSON traces/metrics, Langfuse observations तथा `0.3.0` से सैनिटाइज़्ड Harbor (`harbor.eval.v1`) व SkillsBench (`skillsbench.v1`) ट्रैजेक्टरी एक्सपोर्ट करता है।

- **डिफ़ॉल्ट रूप से निष्क्रिय, ऑप्ट-इन**: इंस्टॉल के बाद `enabled: false` रहता है और कोई बाहरी अनुरोध नहीं जाता; सक्षम करने के बाद Web UI में **Plugins → Installed → Observe** से स्थिति जाँचें।
- **क्यू-पूर्व 3-स्तरीय सैनिटाइज़ेशन**: सटीक संवेदनशील-कुंजी मास्किंग (`prompt_tokens`, `completion_tokens`, `total_tokens`, `tokenCount` को छोड़कर), `WeakSet` सर्कुलर-रेफ़रेंस सुरक्षा (`[Circular]`), क्रेडेंशियल रेगेक्स सफाई और कैरेक्टर ट्रंकेशन।
- **नॉन-ब्लॉकिंग बैचिंग और सीमित ऑफ़लाइन स्पूल**: डिफ़ॉल्ट `5000 ms` या `256` रिकॉर्ड पर असिंक फ्लश; नेटवर्क बंद होने पर `storageDomain` ऑफ़लाइन स्पूल (`10000` रिकॉर्ड व `10 MiB` सीमा, रीप्ले पर Zod सत्यापन) और एक्सपोनेंशियल बैकऑफ़ रीट्राई।

## आर्किटेक्चर और डेटा प्रवाह

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-observe-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-observe-flow-v5-light.svg">
  <img alt="dsh-observe इवेंट कैप्चर, सैनिटाइज़ेशन, बैचिंग और OTLP/Langfuse एक्सपोर्ट आरेख" src="docs/assets/dsh-observe-flow-v5-light.svg" width="100%">
</picture>

1. **रीड-ओनली सब्सक्रिप्शन और सैनिटाइज़ेशन**: `session/event`, `session/flush` और `session/disposed` से turn/step/tool/LLM स्पैन तथा टोकन/लागत मेट्रिक्स तैयार कर क्यू से पहले 3-स्तरीय सैनिटाइज़ेशन करता है।
2. **असिंक बैचिंग और ऑफ़लाइन स्पूल**: मेमोरी बैच और `storageDomain` स्पूल `batch.maxBufferRecords` व 10 MiB सीमा में रहकर डिस्क/मेमोरी सुरक्षित रखते हैं।
3. **ड्यूल-स्टैक एक्सपोर्ट और वैकल्पिक रिमोट नियंत्रण**: OTLP/HTTP JSON (`/v1/traces`, `/v1/metrics`) और/या Langfuse Ingestion API पर समवर्ती पुश, `src/eval-export.ts` द्वारा इवाल ट्रैजेक्टरी एक्सपोर्ट, और `remote.enabled: true` पर Typert `observe/status` व `observe/setEnabled`।

## 3 मिनट में शुरुआत

### 1. प्लगइन इंस्टॉल करें

```bash
dsh plugin --profile <name> add dsh-observe
```

### 2. स्पष्ट रूप से सक्षम करें और बैकएंड कॉन्फ़िगर करें

डिफ़ॉल्ट रूप से बंद (`enabled: false`)। प्रोफ़ाइल कॉन्फ़िग में `enabled: true` और OTLP या Langfuse लक्ष्य सेट करें:

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: <otlp-endpoint> # जैसे पोर्ट 4318 पर स्थानीय OpenTelemetry Collector
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
  langfuse:
    baseUrl: <langfuse-base-url> # जैसे cloud.langfuse.com या सेल्फ़-होस्टेड पता
    traceName: "session {session} turn {turn}"
```

### 3. स्थिति सत्यापित करें

प्रोफ़ाइल रीस्टार्ट करें और Web UI में **Plugins → Installed → Observe** पर `Running` देखें; `remote.enabled: true` के साथ Typert `observe/status` से लाइव क्यू गहराई जाँचें।

## कॉन्फ़िगरेशन

| कुंजी | डिफ़ॉल्ट | विवरण |
| --- | --- | --- |
| `enabled` | `false` | मुख्य स्विच; डिफ़ॉल्ट बंद, `true` करने पर ही कैप्चर व एक्सपोर्ट शुरू होता है। |
| `otlp.endpoint` | `—` | OTLP/HTTP बेस एंडपॉइंट (`/v1/traces` व `/v1/metrics` पर भेजता है)। |
| `otlp.serviceName` | `deepseek-harness` | OTLP संसाधन का `service.name` मान। |
| `langfuse.baseUrl` | Langfuse क्लाउड डिफ़ॉल्ट | Langfuse Ingestion API बेस पता (क्लाउड या सेल्फ़-होस्टेड)। |
| `langfuse.traceName` | `session {session} turn {turn}` | Langfuse Trace नाम टेम्पलेट। |
| `capture.llm` | `true` | LLM कॉल स्पैन, टोकन गणना और अनुमानित लागत मेट्रिक्स कैप्चर करता है। |
| `llm.prompt` | `false` | LLM ऑब्ज़र्वेशन में सैनिटाइज़्ड प्रॉम्प्ट पाठ शामिल करें (डिफ़ॉल्ट बंद)। |
| `llm.reasoning` | `false` | मॉडल रीज़निंग सामग्री कैप्चर करें (डिफ़ॉल्ट बंद)। |
| `batch.maxBufferRecords` | `10000` | ऑफ़लाइन स्पूल अधिकतम रिकॉर्ड संख्या (10 MiB सीमा के साथ FIFO निष्कासन)। |
| `remote.enabled` | `false` | Typert रिमोट `observe` (`observe/status`, `observe/setEnabled`) सक्षम करता है। |

## गोपनीयता, विश्वसनीयता और इवाल एक्सपोर्ट

- **डिफ़ॉल्ट न्यूनतम गोपनीयता जोखिम**: `llm.prompt` और `llm.reasoning` डिफ़ॉल्ट `false` हैं; टेक्स्ट कैप्चर सक्षम करने पर भी 3-स्तरीय सैनिटाइज़ेशन अनिवार्य रहता है।
- **सेशन पर शून्य अवरोध**: सभी आउटबाउंड अनुरोध एक्सपोनेंशियल बैकऑफ़ के साथ असिंक चलते हैं और बैकएंड डाउन होने पर सक्रिय सेशन में त्रुटि नहीं फेंकते।
- **इवाल ट्रैजेक्टरी एक्सपोर्ट (`0.3.0`)**: `src/eval-export.ts` ऑफ़लाइन बेंचमार्किंग के लिए सैनिटाइज़्ड Harbor (`harbor.eval.v1`) और SkillsBench (`skillsbench.v1`) JSON/JSONL उत्पन्न करता है।

## अतिरिक्त दस्तावेज़ और लाइसेंस

- सुरक्षा व गोपनीयता: [SECURITY.md](SECURITY.md) · [PRIVACY.md](PRIVACY.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- चेंजलॉग: [CHANGELOG.md](CHANGELOG.md)
- लाइसेंस: [Apache License 2.0](LICENSE) के तहत जारी।
