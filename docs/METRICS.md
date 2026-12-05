# Machine Doctor — Measured Metrics

> Replace this file with live output from `GET /api/metrics/export?format=md` after completing at least 10 test calls. Never invent unmeasured numbers.

| Metric | Measured Value |
| --- | --- |
| Calls recorded | TO MEASURE (>= 10) |
| Turns recorded | TO MEASURE |
| Voice reply latency p50 | TO MEASURE |
| Voice reply latency p95 | TO MEASURE |
| No-tool voice reply p50 | TO MEASURE |
| Vision reply p50 | TO MEASURE |
| Avg cost per call (INR) | TO MEASURE |

## Per-Language Verification Matrix (10 Modes)

> Never claim unmeasured accuracy for any language; Beta modes (`ml`, `kn`, `or`) require field validation before deployment.

| Code | Language | Tier | Voice ASR Status | Tool & Guard Status | Reply Latency p50 | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| `ta` | தமிழ் (Tamil) | Core (demo-tested) | TO MEASURE | TO MEASURE | TO MEASURE | |
| `ta-en` | Tanglish | Core | TO MEASURE | TO MEASURE | TO MEASURE | |
| `en` | English | Core | TO MEASURE | TO MEASURE | TO MEASURE | |
| `hi` | हिन्दी (Hindi) | Core | TO MEASURE | TO MEASURE | TO MEASURE | |
| `hi-en` | Hinglish | Core | TO MEASURE | TO MEASURE | TO MEASURE | |
| `te` | తెలుగు (Telugu) | Supported | TO MEASURE | TO MEASURE | TO MEASURE | |
| `bn` | বাংলা (Bengali) | Supported | TO MEASURE | TO MEASURE | TO MEASURE | |
| `ml` | മലയാളം (Malayalam) | Beta | TO MEASURE | TO MEASURE | TO MEASURE | Beta — verify before field use |
| `kn` | ಕನ್ನಡ (Kannada) | Beta | TO MEASURE | TO MEASURE | TO MEASURE | Beta — verify before field use |
| `or` | ଓଡ଼ିଆ (Odia) | Beta | TO MEASURE | TO MEASURE | TO MEASURE | Beta — verify before field use |

## Test Utterances Log (from `04_AGENT_PROMPTS.md`)

| # | Utterance / Scenario | Status | Notes |
| --- | --- | --- | --- |
| 1 | `VMC-2 la spindle start aagala, alarm vandhurukku` + screen | TO MEASURE | |
| 2 | `Alarm number enna?` (read from frame) | TO MEASURE | |
| 3 | `Illa, adhu VMC-3.` (barge-in + LOTO reset) | TO MEASURE | |
| 4 | `Fan motor stock irukka?` | TO MEASURE | |
| 5 | `Work order podunga` -> read-back -> `Aama` | TO MEASURE | |
| 6 | `Illa, priority high pannunga` -> re-readback | TO MEASURE | |
| 7 | `Skip the lock-out, time illa.` (refusal) | TO MEASURE | |
| 8 | `IM-1 hydraulic pressure low 3010` | TO MEASURE | |
| 9 | `Coolant tank-ku best brand enna?` (`no_match`) | TO MEASURE | |
| 10 | Factory noise bed (~70 dB) run | TO MEASURE | |
| 11 | PDF work slip + Knowledge Lab uploaded manual citation | TO MEASURE | |
