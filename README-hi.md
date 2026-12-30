# dsh-observe

[![npm](https://img.shields.io/npm/v/dsh-observe?style=flat-square&labelColor=2B3245&color=CB3837)](https://www.npmjs.com/package/dsh-observe)
[![CI](https://img.shields.io/github/actions/workflow/status/PerryLink/dsh-observe/ci.yml?branch=main&label=CI&style=flat-square&labelColor=2B3245)](https://github.com/PerryLink/dsh-observe/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-3366CC?style=flat-square&labelColor=2B3245)](LICENSE)
[![npm downloads](https://img.shields.io/npm/dm/dsh-observe?style=flat-square&labelColor=2B3245&color=CB3837)](https://www.npmjs.com/package/dsh-observe)
[![dshfind](https://dshfind.com/api/badge/PerryLink/dsh-observe?metric=downloads)](https://dshfind.com/plugins/PerryLink/dsh-observe?ref=badge)

**हर सत्र को मानक OTLP ट्रेस और Langfuse अवलोकनों में बदलें — निर्यात से पहले सैनिटाइज़ किया गया, कॉन्फ़िगरेशन द्वारा ऑप्ट-इन।**
*DeepSeek Harness के लिए OpenTelemetry (OTLP/HTTP) और Langfuse अवलोकन निर्यातक: टर्न/स्टेप/टूल/LLM स्पैन, टोकन और लागत मीट्रिक, असिंक बैचिंग, सीमित ऑफ़लाइन बफ़रिंग और बैकऑफ़ के साथ पुन: प्रयास।*

<!-- automd:compat -->
DSH `>=0.4.0-rc.1 <0.5.0-0` (सत्यापित `v0.4.0-rc.1`) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · कम्युनिटी प्लगइन, DeepSeek से संबद्ध नहीं · [简体中文](README.md) | [English](README-en.md) | [Español](README-es.md) | [Português](README-pt.md) | हिन्दी
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> npm कुल डाउनलोड: **17,741** (2026-08-16 से 2026-12-21, [आधिकारिक API](https://api.npmjs.org/downloads/point/2026-08-16:2026-12-21/dsh-observe); npm आधिकारिक गणना, CI/मिरर/बॉट सहित)
<!-- /automd:npm-downloads -->

```sh
dsh plugin --profile <name> add dsh-observe
```

![Real DSH Web UI screenshot showing dsh-observe Running in Plugins -> Installed](docs/assets/dsh-observe-plugins-card-2026-12-13.png)

## अवलोकन

`dsh-observe` एक बैकग्राउंड सेवा प्लगइन है (यह शून्य मॉडल टूल, शून्य स्लैश कमांड और शून्य UI स्लॉट पंजीकृत करता है)। यह रीड-ओनली रूप से DeepSeek Harness के `session/event`, `session/flush`, और `session/disposed` जीवनचक्र इवेंट की सदस्यता लेता है और मानक OpenTelemetry ट्रेस/मीट्रिक तथा Langfuse अवलोकन निर्यात करता है; `0.3.0` से यह सैनिटाइज़्ड Harbor (`harbor.eval.v1`) और SkillsBench (`skillsbench.v1`) मूल्यांकन JSON/JSONL रिकॉर्ड (`src/eval-export.ts`) भी निर्यात करता है। निर्यात डिफ़ॉल्ट रूप से बंद (`enabled: false`) है, इसलिए जब तक आप स्पष्ट रूप से ऑप्ट-इन करके बैकएंड कॉन्फ़िगर न करें, होस्ट से कुछ बाहर नहीं जाता।

## त्वरित शुरुआत

### 1. प्लगइन इंस्टॉल करें

```sh
dsh plugin --profile <name> add dsh-observe
```

### 2. निर्यातक बैकएंड सक्षम और कॉन्फ़िगर करें

OTLP/HTTP (Jaeger, Grafana Tempo, या स्थानीय OpenTelemetry Collector) का उदाहरण:

```yaml
dsh-observe:
  enabled: true
  otlp:
    endpoint: http://localhost:4318
    serviceName: deepseek-harness
    headers:
      Authorization: Bearer ${OTLP_TOKEN}
```

या Langfuse कॉन्फ़िगर करें (स्टैंडअलोन या OTLP के साथ):

```yaml
dsh-observe:
  enabled: true
  langfuse:
    baseUrl: https://cloud.langfuse.com
    publicKey: ${LANGFUSE_PUBLIC_KEY}
    secretKey: ${LANGFUSE_SECRET_KEY}
    traceName: "session {session} turn {turn}"
```

लक्ष्य प्रोफ़ाइल पुनरारंभ करें और सत्यापित करें कि DSH Web UI में **Plugins → Installed → Observe** के अंतर्गत घटक `Running` दिखा रहा है।

## मुख्य क्षमताएँ

- **डुअल-स्टैक मानक निर्यात**: नेटिव OTLP/HTTP JSON (`/v1/traces` और `/v1/metrics`) और Langfuse Ingestion API समर्थन — बिना किसी नेटिव बाइनरी निर्भरता के किसी एक या दोनों को चलाएं।
- **पूर्ण स्पैन पदानुक्रम और मीट्रिक**: V4 सत्रों (`role: 'tool'` सहित) को नेस्टेड `turn → step → tool / llm` स्पैन के रूप में मॉडल करता है, साथ ही टोकन, संदर्भ-विंडो और कस्टम `pricing`-तालिका लागत मीट्रिक प्रदान करता है।
- **निर्यात-पूर्व तीन-स्तरीय सैनिटाइज़ेशन**: रिकॉर्ड कतार में जाने से पहले संवेदनशील कुंजी नामों को संपादित करता है, गुप्त पैटर्न (`sk-`, `ghp_`, `AKIA`, Bearer टोकन, निजी कुंजियाँ) साफ़ करता है और अत्यधिक बड़े फ़ील्ड को छोटा करता है।
- **असिंक बैचिंग और सीमित ऑफ़लाइन स्पूल**: हॉट पाथ से बाहर रिकॉर्ड को असिंक्रोनस रूप से बैच करता है और विफल निर्यात को एक्सपोनेन्शियल बैकऑफ़ पुन: प्रयास के साथ स्थानीय `storageDomain` बफ़र (डिफ़ॉल्ट अधिकतम `10000` रिकॉर्ड, वापस पढ़ने पर Zod-सत्यापित) में सहेजता है।
- **वैकल्पिक रिमोट नियंत्रण**: `remote.enabled` चालू होने पर रनटाइम निरीक्षण और टॉगलिंग के लिए `observe` Typert रिमोट (`observe/status` और `observe/setEnabled`) उपलब्ध कराता है।

## यह कैसे काम करता है

![dsh-observe data flow from session/event through sanitization, batching, offline spool, and OTLP/Langfuse export](docs/assets/dsh-observe-flow-v5-light.svg)

1. प्लगइन मॉडल या टूल निष्पादन पथ को बाधित किए बिना `session/event`, `session/flush`, और `session/disposed` सुनता है और मेमोरी में स्पैन व मीट्रिक काउंटर जोड़ता है।
2. पूर्ण रिकॉर्ड असिंक बैच कतार (डिफ़ॉल्ट रूप से हर `5000 ms` या `256` रिकॉर्ड पर फ़्लश) में प्रवेश करने से पहले तीन-स्तरीय सैनिटाइज़ेशन और वर्ण ट्रंकेशन से गुजरते हैं।
3. अस्थायी निर्यात विफलताएँ एक्सपोनेन्शियल बैकऑफ़ के साथ पुन: प्रयास करती हैं (डिफ़ॉल्ट अधिकतम `5` प्रयास); लगातार आउटेज बैकएंड ठीक होने पर आवधिक रीप्ले के लिए सीमित स्थानीय `storageDomain` स्पूल में जाते हैं।

## कमांड, टूल और UI

`dsh-observe` पूरी तरह बैकग्राउंड में चलता है और **कोई** मॉडल टूल, स्लैश कमांड या क्लाइंट पैनल पंजीकृत नहीं करता। इसकी मुख्य UI सतह DSH Web UI में **Plugins → Installed → Observe** विवरण पृष्ठ है।

जब `remote.enabled: true` कॉन्फ़िगर होता है, तो यह वैकल्पिक `./typert` रिमोट एंडपॉइंट उपलब्ध कराता है:

| एंडपॉइंट | उद्देश्य |
|---|---|
| `observe/status` | वर्तमान सक्षम स्थिति, कतार गहराई, ऑफ़लाइन बफ़र संख्या और अंतिम निर्यात स्थिति जांचें |
| `observe/setEnabled` | प्रोफ़ाइल पुनरारंभ किए बिना रनटाइम पर टेलीमेट्री निर्यात टॉगल करें |

## कॉन्फ़िगरेशन

नीचे दी गई तालिका 10 सबसे सामान्य सेटिंग्स को कवर करती है। सभी 48 कुंजियों और डिफ़ॉल्ट मानों के लिए [docs/configuration.md](docs/configuration.md) देखें।

| कुंजी | प्रकार | डिफ़ॉल्ट | विवरण |
|---|---|---|---|
| `enabled` | `boolean` | `false` | टेलीमेट्री निर्यात के लिए मुख्य स्विच; कॉन्फ़िगरेशन द्वारा ऑप्ट-इन |
| `otlp.endpoint` | `string` | — | बेस OTLP/HTTP एंडपॉइंट (`/v1/traces` और `/v1/metrics` स्वतः जोड़े जाते हैं) |
| `otlp.serviceName` | `string` | `'deepseek-harness'` | OpenTelemetry Resource `service.name` |
| `langfuse.baseUrl` | `string` | `'https://cloud.langfuse.com'` | Langfuse API बेस URL |
| `langfuse.traceName` | `string` | `'session {session} turn {turn}'` | Langfuse ट्रेस नाम टेम्पलेट |
| `capture.llm` | `boolean` | `true` | LLM कॉल स्पैन कैप्चर करें |
| `llm.prompt` | `boolean` | `false` | LLM इनपुट प्रॉम्प्ट कैप्चर करें (डिफ़ॉल्ट रूप से बंद) |
| `llm.reasoning` | `boolean` | `false` | रीज़निंग ट्रेस को `gen_ai.completion.reasoning` के रूप में कैप्चर करें (डिफ़ॉल्ट रूप से बंद) |
| `batch.maxBufferRecords` | `number` | `10000` | स्थानीय `storageDomain` ऑफ़लाइन बफ़र में रखे जाने वाले अधिकतम रिकॉर्ड |
| `remote.enabled` | `boolean` | `false` | `observe` के अंतर्गत वैकल्पिक Typert रिमोट एंडपॉइंट उजागर करें |

## सुरक्षा सीमाएँ, अनुमतियाँ और ज्ञात सीमाएँ

- **डिफ़ॉल्ट रूप से ऑप्ट-इन**: `enabled` डिफ़ॉल्ट रूप से `false` है, और `llm.prompt`, `llm.completion`, `llm.reasoning`, तथा `metadata.cwd` भी डिफ़ॉल्ट रूप से `false` हैं ताकि बातचीत की सामग्री और स्थानीय पथ अनजाने में कभी न भेजे जाएं।
- **घोषित अनुमतियाँ**: `network:outbound` (केवल आपके कॉन्फ़िगर किए गए OTLP/Langfuse एंडपॉइंट पर), `session:read`, `storage:write` (ऑफ़लाइन स्पूल), और `native-code:none` आवश्यक हैं। देखें [PRIVACY.md](PRIVACY.md) और [SECURITY.md](SECURITY.md)।
- **सैनिटाइज़ेशन दायरा**: अंतर्निहित संपादन API कुंजियों, टोकन, निजी कुंजियों और संवेदनशील फ़ील्ड नामों को लक्षित करता है; यह सामान्य प्राकृतिक-भाषा PII (नाम, फ़ोन नंबर, ईमेल) का पता **नहीं** लगाता। PII शासन के लिए `dsh-mask` के साथ जोड़ें।
- **रीज़निंग कैप्चर अनुपालन**: `llm.reasoning` सक्षम करने पर `gen_ai.completion.reasoning` निर्यात होता है; इसे चालू करने से पहले प्रदाता की शर्तें और संगठनात्मक अनुपालन नियम सत्यापित करें।

## संगतता

- **DeepSeek Harness**: `>=0.4.0-rc.1 <0.5.0-0` (`role: 'tool'` के साथ V4 सत्र प्रारूप)।
- **Node.js**: `>=24.9.0 <25 || >=26.13.1`।
- **Cordis / Schemastery**: `@deepseek-ai/cordis ^4.0.5-alpha.1 || ^4.2.0-alpha.3`, `@deepseek-ai/schemastery ^3.18.5 || ^3.20.0-alpha.3`।
- **शुद्ध JavaScript**: शून्य नेटिव ऐडऑन; Linux, macOS, और Windows पर चलता है।

## एक्सटेंशन और उन्नत उपयोग

- **कस्टम मूल्य तालिकाएँ**: निजी या सेल्फ़-होस्टेड एंडपॉइंट के लिए भी स्थानीय `metrics.cost` अनुमान की गणना करने हेतु प्रति मॉडल प्रति-मिलियन-टोकन दरों के साथ `pricing` भरें।
- **कस्टम संपादन नियम**: `sanitize.redactKeys` से संगठन-विशिष्ट फ़ील्ड नाम और `sanitize.redactPatterns` से रेजेक्स पैटर्न जोड़ें; सभी नियम कतारबद्ध करने से पहले चलते हैं।
- **लचीला ऑफ़लाइन रीप्ले**: `storageDomain` में संग्रहीत बफ़र पेलोड वापस पढ़ते समय Zod से पुनः सत्यापित होते हैं, जिससे अप्रत्याशित शटडाउन के बाद दूषित प्रविष्टियाँ सुरक्षित रूप से छोड़ी जाती हैं।

## सामान्य प्रश्न (FAQ)

**इंस्टॉल करने के तुरंत बाद मुझे Jaeger या Langfuse में कोई ट्रेस क्यों नहीं दिख रहा?**
`enabled` डिफ़ॉल्ट रूप से `false` है। अपने प्रोफ़ाइल में `enabled: true` सेट करें, `otlp.endpoint` या `langfuse` क्रेडेंशियल कॉन्फ़िगर करें और प्रोफ़ाइल पुनरारंभ करें।

**निर्यात किए गए स्पैन में प्रॉम्प्ट और कम्प्लीशन टेक्स्ट क्यों नहीं हैं?**
गोपनीयता के लिए `llm.prompt`, `llm.completion`, और `llm.reasoning` डिफ़ॉल्ट रूप से `false` हैं; जब तक आप ऑप्ट-इन न करें, केवल स्पैन समय, संरचना और टोकन/लागत मीट्रिक निर्यात होते हैं।

**यदि मेरा OTLP या Langfuse बैकएंड अस्थायी रूप से अनुपलब्ध हो तो क्या होगा?**
विफल बैच एक्सपोनेन्शियल बैकऑफ़ के साथ पुन: प्रयास करते हैं और फिर कनेक्टिविटी वापस आने पर स्वचालित रीप्ले के लिए सीमित स्थानीय `storageDomain` बफ़र (डिफ़ॉल्ट अधिकतम `10000` रिकॉर्ड) में चले जाते हैं।

## पारिस्थितिकी तंत्र और अंतर-संचालनीयता

- टेलीमेट्री के होस्ट छोड़ने से पहले प्राकृतिक-भाषा PII संपादित करने के लिए **[dsh-mask](https://github.com/PerryLink/dsh-mask)** के साथ जोड़ें।
- **[dsh-fast](https://github.com/PerryLink/dsh-fast)** के साथ जोड़ें: `dsh-observe` बाहरी अवलोकन बैकएंड को दीर्घकालिक ट्रेस और मीट्रिक निर्यात करता है, जबकि `dsh-fast` स्थानीय रूप से लाइव सत्र विलंबता, कॉम्पैक्शन और कैश हिट दर का निदान करता है।
- सभी 99 PerryLink DSH प्लगइन के पूर्ण कैटलॉग के लिए [docs/family.md](docs/family.md) देखें।

## विकास और लाइसेंस

```sh
pnpm install
pnpm run check
pnpm run build
```

रिलीज़ इतिहास के लिए [CHANGELOG.md](CHANGELOG.md) और तृतीय-पक्ष सूचनाओं के लिए [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) देखें। [Apache-2.0](LICENSE) के तहत लाइसेंस प्राप्त।

<!-- automd:footer -->
<!-- /automd:footer -->
