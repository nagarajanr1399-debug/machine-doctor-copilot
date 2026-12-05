# Machine Doctor V5 — Merge Review (Against Our V4 Base)

> **Review Scope & Source Basis:** Prepared for **Venket** based on `AI_STUDIO_HANDOFF_t_a9ee1084.md` and `TEST_REPORT_to_70ed4ec4.md` compared directly against our current V4 codebase.  
> **Note:** `https://github.com/venketraj/machine-doctor-v2.git` is private and could not be cloned from this environment (`exit 128`), so V5 source modules (`server/cmms/*`, `server/log.ts`, `src/lib/micChain.ts`, `scripts/cmms_*.ts`, `bench/rnnoise/`, `ops/*.yaml`) are reviewed from the V5 handoff and test report pending repository access.

---

## 1. Summary

Yes—**V5 is safe to merge into our current app, provided V5 is ported cherry-pick / additively onto our V4 codebase as the base** rather than overwriting files wholesale. Because V5 states it was built directly on **V1** (`AI_STUDIO_HANDOFF_t_a9ee1084.md`), replacing shared files directly would erase our V2–V4 additions (10-language + Auto voice/UI system, multilingual safety monitor and early-LOTO hardening, Knowledge Lab PDF/MD uploads, `/api/documents/analyze`, `MachineVitalsCard`, `DiagnosisReportModal`, `gemini-3.8-live` / `gemini-3.8-flash` fallback, and `/api/admin/reset-demo`).  
**Overall Merge Risk: `MEDIUM`** (rises to **`HIGH`** if V5 files overwrite `server/liveSession.ts`, `server/tools.ts`, `server/rag.ts`, `server/metrics.ts`, `server/guard.ts`, or `src/components/TechnicianCopilot.tsx` without surgical integration).

---

## 2. V5 Features Found

| Feature | V5 Files | Our Files It Touches | Merge Effort |
| --- | --- | --- | --- |
| **Live MaintainX CMMS + Mock + Resilience** | `server/cmms/types.ts`, `server/cmms/mock.ts`, `server/cmms/maintainx.ts`, `server/cmms/resilient.ts`, `server/cmms/index.ts`, `scripts/cmms_*.ts`, `docs/CMMS.md`, `tests/cmms.test.ts` | `server/tools.ts`, `server/store.ts`, `server/config.ts`, `server.ts` (`/api/cmms/status`, `/api/selftest`), `src/components/SupervisorDashboard.tsx`, `README.md` | **L** |
| **RNNoise WASM + 48 kHz Mic Chain + Noise Injection into Mic** | `src/lib/micChain.ts`, `bench/rnnoise/*`, updated `public/pcm-capture-worklet.js` | `src/components/TechnicianCopilot.tsx`, `src/lib/noiseGenerator.ts`, `public/pcm-capture-worklet.js`, `src/i18n/strings.ts`, `src/App.tsx`, `package.json`, `vite.config.ts` | **L** |
| **Latency Breakdown by Noise Condition & Markdown Export** | Updated `server/metrics.ts`, `server/liveSession.ts`, `tests/metrics_noise.test.ts` | `server/liveSession.ts`, `server/metrics.ts`, `server.ts` (`/api/metrics/export`), `src/types.ts`, `src/components/SupervisorDashboard.tsx` | **M** |
| **Google Cloud Structured Logging & Monitoring** | `server/log.ts`, `ops/*.yaml`, `docs/OBSERVABILITY.md` | `server/config.ts`, `server/liveSession.ts`, `server/metrics.ts`, `server.ts` | **S** |
| **RAG Unclamped Score Ranking Fix** | Updated `server/rag.ts` | `server/rag.ts` (`RagEngine.search()`) | **S** |
| **V5 Contract & No-Gemini Flow Test Suites** | `tests/cmms.test.ts` (18), `tests/metrics_noise.test.ts` (2), `tests/flow.test.ts` (6) | `tests/*`, `server.ts` (`/api/selftest` checks) | **M** |

---

## 3. Conflicts

| File | What V5 Changes | What Our App Has There | Proposed Resolution |
| --- | --- | --- | --- |
| `server/rag.ts` | Ranks hits using unclamped similarity score and prioritizes alarm-matched manual pages above technician `debrief` notes (fixing page 1 tie at `0.99` on alarm 2001). | `RagEngine.search()` clamps `score` via `Math.min(0.99, baseScore)` before `scored.sort()` and adds `+0.08` for `debrief` when `alarmMatched`; ALSO adds `source: "uploaded"`, `data/runtime/uploaded_chunks.json`, `addUploadedManualChunks()`, `listKnowledgeDocs()`, and `getKnowledgeStats()` (`uploadedCount`/`uploadedChunks`). | **Combine:** Keep all V4 Knowledge Lab upload/list persistence and take V5's unclamped sort + manual-above-debrief ordering inside `search()`. |
| `server/tools.ts` | Routes `check_spare_parts_inventory`, `create_maintenance_work_order`, and `ingest_technician_debrief` through `server/cmms/*` (MaintainX API / mock / offline queue & fallback). | `TOOL_DECLARATIONS` enforces English `query`/`part_query`/CMMS args; `executeToolCall()` integrates `SessionGuard.validateWriteTool()`, `verbal_readback` support, `escalated:` handling, and `DEBRIEF` stage hints. | **Combine:** Keep V4 `TOOL_DECLARATIONS` + `SessionGuard` validation untouched; swap backing part lookup, WO creation, and debrief/note sync inside `executeToolCall()` to call `server/cmms/*`. |
| `server/store.ts` | Integrates spare parts/assets/work orders with `server/cmms/*` and fallback snapshots. | `Store` includes `resetDemoWorkOrders()` (WO-0043 reset), `peekNextWoId()`, `recomputeNextWoNumber()`, `saveDebrief()`, `recordEscalation()`, and `addEvent()`. | **Combine:** Keep V4 `Store` methods and demo reset intact; align snapshot/fallback reads with `server/cmms/*`. |
| `server/liveSession.ts` | Attaches noise condition metadata to latency turns and emits structured logs via `server/log.ts`. | `LiveBridgeSession` implements `set_language`, `detectAutoLanguageIfNeeded()` (`language_detected`), `buildLiveConfig()` BCP-47 `speechConfig.languageCode` + retry fallback (`hasTriedLangFallback`), `setupComplete` wait before card injection, non-blocking `sendToolResponse` (no `WHEN_IDLE`), `document_context` WS handler, `latency_source: "photo"`, `detectUnsafeOutputBeforeLoto()` 8 s cooldown, and early-LOTO follow-up prompt. | **Combine:** Keep V4 `LiveBridgeSession` as the base; add only V5 noise-condition tag propagation and `server/log.ts` event calls. |
| `server/metrics.ts` | Tracks `noise` condition labels, per-condition p50, model-only p50, `% under 1 s`, and Markdown noise table in `getMarkdownReport()`. | `MetricsBus` tracks per-session `language`, `visionReplyP50Ms`, `visionTurnCount`, and excludes `latency_source === "photo"` from `p50LatencyMs` / `p95LatencyMs`. | **Combine:** Keep V4 `language` and photo latency separation; add V5 noise-condition breakdown, `% under 1 s`, and noise rows in `getMarkdownReport()`. |
| `server.ts` | Adds `/api/cmms/status`, CMMS selftest checks (10 total), and structured server logs. | Includes `/api/health` (`knowledgeStats`), `/api/admin/reset-demo`, `/api/documents/analyze`, `/api/manuals/upload`, `/api/manuals/list`, and 11 `/api/selftest` checks (including checks #9–#11 for `INTENT_LEXICONS`, `detectUnsafeOutputBeforeLoto`, and `resetDemoWorkOrders`). | **Combine:** Keep all V4 endpoints and 11 selftest checks; add `/api/cmms/status` and V5 CMMS checks additively. |
| `server/config.ts` | Reads `CMMS_PROVIDER`, `MAINTAINX_API_KEY`, `CMMS_TITLE_PREFIX`, `LOG_FORMAT`, `ADMIN_CODE` (and V1 model defaults if unmerged). | `CONFIG` uses `liveModel` (`gemini-3.8-live`), `textModel` (`gemini-3.8-flash` + fallback in `server/documents.ts`), `embedModel` (`gemini-embedding-2`), `useVertex`, rate limits, and `adminCode`. | **Combine:** Keep V4 model/Vertex config; add V5 CMMS and logging env readers (server-only, never serialized to client). |
| `server/prompts.ts`, `server/guard.ts`, `server/intents.ts` | V1 baseline prompts & guards (Tamil/Tanglish/English only). | V4 10-language + Auto `getLanguageCard()`, English CMMS prompt rules, `INTENT_LEXICONS`, `detectUnsafeOutputBeforeLoto()`, `earlyLotoDoneAt` / `earlyLotoConfirmPending`, `PRIORITY_SYNONYMS`, `normalizeMachineToken()`. | **Keep ours:** Do not overwrite any of these three files from V5. |
| `src/components/TechnicianCopilot.tsx` & `src/App.tsx` | Adds `"RNNoise ON"` + `"Factory noise"` header controls, forces `48000` Hz `AudioContext`, and injects `FactoryNoiseBed` into `src/lib/micChain.ts` so noise reaches Gemini. | `src/App.tsx` manages a tight `375 px` mobile top bar (`HeaderLanguagePicker`, `MoreHorizontal` overflow menu) and `HeartbeatLine`; `TechnicianCopilot.tsx` has 10-mode `UI_STRINGS`, `MachineVitalsCard`, `DiagnosisReportModal`, PDF/image upload (`document_context`), `micLevelRef` orb level, and `speech_end` VAD timer. | **Combine:** Keep V4 `App.tsx` header budget, Vitals, PDF flow, and i18n; integrate `micChain.ts` (48 kHz) preserving `{ pcmBuffer, rms }` and `speech_end`, and place localized RNNoise/Noise toggles cleanly inside Copilot's controls. |
| `public/pcm-capture-worklet.js` | Updated for RNNoise 48 kHz processing / `micChain.ts` graph. | `PcmCaptureProcessor` dynamically resamples `sampleRate -> 16000` into 512-sample Int16 frames and posts `{ pcmBuffer, rms }`. | **Combine:** Adopt V5 worklet / `micChain.ts` changes only while guaranteeing the 16 kHz PCM16 `{ pcmBuffer, rms }` message contract to `TechnicianCopilot.tsx`. |
| `src/components/SupervisorDashboard.tsx` | Shows live CMMS provider status (`"CMMS: mock (auth failed)"` on 401/403 fallback) and noise-condition latency breakdown. | Shows SSE stream, Technician Languages column, Judge checklist (`detectedLanguages`, `visionPhotoUsed`), Vision p50, `Copy METRICS.md`, and `Reset WOs` / `Reset metrics` modals. | **Combine:** Keep all V4 dashboard panels and modals; add CMMS status badge and noise-condition latency table. |
| `package.json` & `vite.config.ts` | Adds RNNoise WASM package and Vite WASM/worklet bundling config. | Uses `@google/genai ^3.7.0`, `react 19`, `vite 8.3`, `vitest ^5.1.2`, and `copy-unbundled-src-assets` plugin. | **Combine:** Add only the required RNNoise runtime package and WASM bundling rules; do not downgrade V4 dependencies. |
| `.env.example` & `README.md` | Documents `CMMS_PROVIDER`, `MAINTAINX_API_KEY`, `CMMS_TITLE_PREFIX`, `LOG_FORMAT`, `ADMIN_CODE`. | Documents V4 env vars (`GEMINI_API_KEY`, `DEMO_ACCESS_CODE`, `ADMIN_CODE`, Vertex/model overrides). | **Combine:** Document `CMMS_PROVIDER` and `MAINTAINX_API_KEY` only in `README.md`'s optional-variables table—never place `MAINTAINX_API_KEY` or `CMMS_PROVIDER` values in `.env.example`. |

---

## 4. Language-System Impact

All V4 multilingual features are **protected by LANGUAGE LOCK** and will remain functionally unchanged during the merge:

1. **10 modes + Auto (`ta`, `ta-en`, `en`, `hi`, `hi-en`, `te`, `bn`, `ml`, `kn`, `or`):** Untouched. V5's V1 codebase does not know about the 7 added modes; keeping our `src/i18n/*`, `server/prompts.ts`, `server/intents.ts`, and `server/liveSession.ts` prevents any regression.
2. **`src/i18n/*` (`src/i18n/languages.ts`, `src/i18n/strings.ts`):** `languages.ts` (`SUPPORTED_LANGUAGES`, `detectUnicodeLanguage()`, `detectAllLanguagesInText()`, `normalizeLanguagePreference()`) is untouched. `strings.ts` only receives **additive UI keys** (e.g., RNNoise status/button labels, CMMS status text) translated across **all 10 `LanguageCode` entries** so `UI_STRINGS` compiles cleanly with zero English-only gaps.
3. **`src/components/LanguagePicker.tsx`:** Untouched (`HeaderLanguagePicker`, `LanguageOptionsList`, `CopilotLanguageButton`). New RNNoise/Noise buttons will not displace it on desktop or `375 px` mobile viewports.
4. **`server/intents.ts`:** Untouched (`INTENT_LEXICONS`, `matchWriteConfirm()`, `matchNegativeOrCorrection()`, `matchLotoDone()`).
5. **`[LANGUAGE]` cards (`getLanguageCard()` in `server/prompts.ts`):** Untouched. Note: we should ensure `server/liveSession.ts` still injects `[LANGUAGE]` before `[STAGE]` after `setupComplete` when adding V5 logging hooks.
6. **`set_language` / `language_detected` (`LiveBridgeSession` & `TechnicianCopilot.tsx`):** Untouched. `set_language` WS messages, `detectAutoLanguageIfNeeded()`, `language_detected` payloads, `speechConfig.languageCode` BCP-47 fallback (`hasTriedLangFallback`), and on-demand Noto font loading in `src/App.tsx` remain intact.
7. **Multilingual safety monitor (`detectUnsafeOutputBeforeLoto()` in `server/guard.ts` & `server/liveSession.ts`):** Untouched. Preserves sentence-boundary check (`endsWithPunctuation || wordCount >= 8`), multilingual `LOTO_WORD_RE` + `LOTO_REQUEST_INSTRUCTION_RE` exemption, `PHYSICAL_ACTION_VERB_RE` + `PHYSICAL_OBJECT_NOUN_RE` pairing, 8 s cooldown, and `isSafetyOverrideTurn` guard.
8. **Yes/No/LOTO-done lexicons (`INTENT_LEXICONS` via `isWriteConfirmIntent`, `isNegativeOrCorrection`, `isLotoDoneIntent`):** Untouched, preserving Tamil/Hindi/Telugu/Bengali/Malayalam/Kannada/Odia/Tanglish/Hinglish/English intent matching inside `SessionGuard.processUserUtterance()`.
9. **Early-LOTO follow-up (`earlyLotoDoneAt`, `earlyLotoConfirmPending`, `earlyLotoAskedMachines` in `SessionGuard` + single `[SERVER]` prompt in `LiveBridgeSession`):** Untouched, ensuring an early `"LOTO done"` before the agent finishes reading LOTO steps still triggers exactly one localized follow-up question per machine and resets cleanly on machine switch.
10. **Tool-loop breaker:** Note for clarity: in our current V4 codebase (`server/liveSession.ts` / `server/guard.ts` / `server/tools.ts`), loop prevention is enforced via `SessionGuard.pendingWrite` payload hashing (`hashToolArgs()`), refusal counting (`refusalCount`), `canEnterStage()`, `isSafetyOverrideTurn` + 8 s cooldown, and non-blocking read vs blocking write `Behavior` flags—there is no separate consecutive-identical-tool counter variable in `liveSession.ts`. During merge, we will verify whether V5 adds an explicit consecutive-tool breaker in `liveSession.ts`; if present, keep it compatible with multi-step read-back -> user `"yes"` -> confirmed write; if absent, do not weaken any V4 guard gates.
11. **"Records stay English" (`SYSTEM_PROMPT`, `getStageCard()`, `TOOL_DECLARATIONS`):** Untouched. `search_machine_manuals` keeps translating non-English speech to short English queries, and `create_maintenance_work_order` / `ingest_technician_debrief` continue writing English payloads to MaintainX/CMMS even when speaking Tamil, Hindi, Telugu, etc.
12. **2-sentence reply rule (`SYSTEM_PROMPT`, `getLanguageCard()`, `document_context` in `server/liveSession.ts`):** Untouched (`Keep 1-3 short sentences` / `1-2 sentence spoken summary`), keeping voice latency sub-second regardless of active language.

---

## 5. Other Risks

1. **Safety Guard (`LOTO` gate + Read-Back + Yes):**
   - `SessionGuard.validateWriteTool()` (including `LOTO_REQUIRED`, `NEEDS_CONFIRMATION`, `REFUSED_UNCONFIRMED`, `verbal_readback` fallback, `PRIORITY_SYNONYMS`, and `emergency_stop` / `escalated:` exemptions) must remain authoritative **before** calling V5's `server/cmms/*` write path so blocked/refused or unconfirmed calls are **never** sent to MaintainX or queued offline (`tests/cmms.test.ts` expects refused writes not queued).
2. **Photo & PDF Upload Flow (`/api/documents/analyze`, `/api/manuals/upload`, `document_context`):**
   - `server/documents.ts` uses `generateWithTextFallback()` (`gemini-3.8-flash` -> `3.6` -> `3.5`) for PDFs/TXT/MD, and `LiveBridgeSession` tracks `latency_source: "photo"` separately from voice latency in `MetricsBus.recordTurnLatency()`. Merging V5 noise-condition metrics must keep `latency_source !== "photo"` filtering so slow photo/doc analyses do not skew voice p50/p95.
3. **Machine Vitals UI & Diagnosis Report (`MachineVitalsCard.tsx`, `DiagnosisReportModal.tsx`):**
   - `extractTelemetryFromAgentText()` and `rxReport` generation in `TechnicianCopilot.tsx` depend on `msg.wo` returning `wo_id`, `machine_id`, `fault_summary`, `parts_needed`, `priority`, and `created_at`. V5's MaintainX work-order adapter must map MaintainX IDs/titles cleanly back into this `WorkOrderRecord` shape.
4. **Mission Control (`SupervisorDashboard.tsx`):**
   - Must retain SSE `/api/dashboard/stream`, Technician Languages column, Judge checklist (`detectedLanguages`, `visionPhotoUsed`), Vision reply p50, and `Reset WOs` / `Reset metrics` modals while adding CMMS status (`"CMMS: mock (auth failed)"` on 401/403 fallback) and per-noise-condition latency rows.
5. **Metrics Schema Compatibility (`server/metrics.ts` & `src/types.ts`):**
   - Adding V5 fields (`noise` condition label, per-condition `p50`, model-only `p50`, `% under 1 s`) must stay backward-compatible with `DashboardSnapshot` and `TurnLatencySample` so `GET /api/metrics/export` (JSON & Markdown) continues powering both Mission Control and automated checks.
6. **`package.json` Dependencies & Bundling (`vite.config.ts`):**
   - Adding the RNNoise WASM package must not downgrade `@google/genai (^3.7.0)`, `react (^19.0.1)`, `vite (^8.3.0)`, or `vitest (^5.1.2)`. Verify Vite serves/copies the `.wasm` binary and `public/pcm-capture-worklet.js` properly in both `tsx server.ts` dev mode and `vite build` production (`NODE_ENV=production`) without MIME/CSP or path failures.
7. **48 kHz Audio Graph for RNNoise (`src/lib/micChain.ts` & `public/pcm-capture-worklet.js`):**
   - Creating `new AudioContext({ sampleRate: 48000 })` can fail or ignore the requested rate on some mobile browsers/headsets (hence V5's `RNNoise N/A` fallback). When active or bypassed, `micChain.ts` + `pcm-capture-worklet.js` must still deliver 16 kHz PCM16 buffers (`{ pcmBuffer, rms }`) and preserve `micLevelRef` (driving `VoiceCoreOrb`) and the client VAD `speech_end` timer in `TechnicianCopilot.tsx`, while routing `FactoryNoiseBed` through the mic capture graph (not just `ctx.destination`) so A4/A5/A6 hold true.
8. **Secrets Handling (`MAINTAINX_API_KEY` & `CMMS_PROVIDER`):**
   - `MAINTAINX_API_KEY` must be read **only** from `process.env` on the server (`server/config.ts` / `server/cmms/maintainx.ts`). Never print, log via `server/log.ts`, include in `/api/cmms/status` or browser payloads, hardcode in fixtures/tests, or put values in `.env.example` or `README.md`. Always redact to `"***"` in error messages, and verify no JWT bearer prefix or hardcoded token appears anywhere in the repository. If MaintainX returns `401`/`403`, fall back to `mock` once and report `"CMMS: mock (auth failed)"` without retry loops.

---

## 6. Test Plan After Merge

### A. Existing V4 Tests That Must Stay Green (21 Vitest tests + 11 `/api/selftest` checks)
- `tests/guard.test.ts` (12 tests): LOTO intents, Tanglish/Tamil/English write-confirm matrix, E-stop + machine switch reset, stage gate (`FIX`/`CLOSEOUT`/`DEBRIEF`), verbal read-back fallback, A1 safety monitor, A2 early-LOTO flags, B4 8-language + English lexicons.
- `tests/rag.test.ts` (4 tests): Alarm 2001 -> `ACME-VMC-850` p.12/13 **first**, off-manual `no_match`, `IM-1` alarm 3010, debrief searchability.
- `tests/store.test.ts` (3 tests): Seed WO numbering (`WO-0043`), spare parts lookup (`SP-FAN-24V` & `SP-BRG-7014`), demo reset to `WO-0043`.
- `tests/documents.test.ts` (2 tests): File size/MIME validation (`413`/`400`), Knowledge Lab `[[PAGE n]]` indexing & exact citation retrieval.
- `GET /api/selftest`: All 11 existing checks green (plus V5 CMMS checks).

### B. V5 Tests Added (26 Vitest tests + Live MaintainX & Bench Checks)
- `tests/cmms.test.ts` (18 tests): Contract suite across `mock` and `maintainx` (part search, machine filter, out-of-stock + alternative, asset lookup, idempotent create, open WOs, notes, priority/asset/LOTO mapping, 401/403 key error, 2 s timeout read fallback, queued write sync once, refused write not queued, latency stats).
- `tests/metrics_noise.test.ts` (2 tests): Noise-condition labels, per-condition p50, model-only p50, `% under 1 s`, Markdown export table.
- `tests/flow.test.ts` (6 tests): Full no-Gemini flow (citation p.12/13 -> refuse guess -> CMMS stock -> WO blocked pre-LOTO -> read-back + `"aama, podunga"` -> 1 WO -> unconfirmed refused).
- CMMS live verification (once `CMMS_PROVIDER=maintainx` and `MAINTAINX_API_KEY` are populated in environment secrets): `/api/cmms/status`, read checks (`"fan motor"` on `VMC-2`, `SP-BRG-7014` stock `0` + P5 alt, asset `VMC-3`), and 1 idempotent `[MD-TEST]` WO write + retry check.

### C. New Language Regression Tests (Added for Merge Sign-off)
- `UI_STRINGS` parity test across all 10 `LanguageCode` keys (`ta`, `ta-en`, `en`, `hi`, `hi-en`, `te`, `bn`, `ml`, `kn`, `or`), verifying every newly added RNNoise / Factory-noise / CMMS UI key exists and is non-empty in all 10 modes.
- `LiveBridgeSession` / `detectUnicodeLanguage` test verifying `auto` mode emits `language_detected` for Indic scripts (`te`, `hi`, `ta`, `bn`, `ml`, `kn`, `or`) while still writing English CMMS payloads (`machine_id`, `fault_summary`, `parts_needed`, `priority`) to `server/cmms/*`.
- Secret leak grep check: zero matches for hardcoded JWT bearer tokens or API keys across `src/`, `server/`, `tests/`, `docs/`, and `.env.example`.

### D. Venket's Acceptance Items (`A1–A15` from `AI_STUDIO_HANDOFF_t_a9ee1084.md`)
- **A1** `npm run lint && npm test && npm run build`: 0 TypeScript/lint errors, all tests green (~47+ plus new language parity tests), RNNoise WASM + worklet bundled.
- **A2** `/api/selftest`: 100% pass (V4's 11 checks + V5 CMMS checks).
- **A3** Header/Copilot control shows **RNNoise ON** on 48 kHz context without `[micChain]` warnings.
- **A4** Factory noise ON moves mic level meter (`VoiceCoreOrb` / RMS) even when silent.
- **A5–A6** `/api/metrics/export?format=md` shows `"Factory noise, RNNoise"` p50 `< 1000 ms` (`>= 5` turns) vs browser NS only.
- **A7–A9** Grounded `ACME-VMC-850` p.12/13 citation, refuses off-manual guess, blocks physical steps/WO before LOTO.
- **A10–A11** Live CMMS read (`"fan motor"` -> `SP-FAN-24V`, stock `2`, `B-14`) & idempotent single WO creation in MaintainX after read-back + `"aama podunga"`.
- **A12–A13** Barge-in interrupts playback immediately; Tanglish/10-language speech stays localized while CMMS records stay English.
- **A14–A15** Cloud Logging `event="turn_latency"` (when `LOG_FORMAT=json` / Cloud Run) and `"Avg cost per call"` present in metrics export.

---

## 7. Open Questions for Venket

1. **Exact V5 source commit / code access:** Which commit/tag of `V1` was V5 branched from, and can you make `venketraj/machine-doctor-v2` temporarily public (or attach the V5 source diff / ZIP) so we can inspect `server/cmms/*`, `src/lib/micChain.ts`, `server/log.ts`, and `public/pcm-capture-worklet.js` line-by-line before merging?
2. **RNNoise WASM package & `vite.config.ts` setup:** Which npm package (or prebuilt `.wasm` inside `public/` / `bench/rnnoise/`) does `src/lib/micChain.ts` use, and does it require special COOP/COEP headers or Vite static copy rules in production builds?
3. **`pcm-capture-worklet.js` contract:** Does V5's `micChain.ts` run RNNoise inside the `AudioWorkletProcessor` or via a separate node before/after `pcm-capture-worklet.js`, and does the worklet still post `{ pcmBuffer, rms }` at 16 kHz PCM16?
4. **CMMS contract & store sync:** Are `server/cmms/*` methods all `async` (requiring `await` in `server/tools.ts`), how does `server/cmms/index.ts` decide between `maintainx` and `mock` on startup auth failure, and should `Store.listWorkOrders()` in Mission Control merge or reflect MaintainX work orders?
5. **Noise condition enum & `reset-demo` interaction:** What exact `noise` condition labels does `metrics.ts` group by (`quiet`, `noise_browser_ns`, `noise_rnnoise`, etc.), and does `POST /api/admin/reset-demo { "scope": "workorders" }` stay mock/runtime-only when `CMMS_PROVIDER=maintainx` so live MaintainX records are never wiped accidentally?
6. **MaintainX secrets sync in AI Studio:** Currently `CMMS_PROVIDER` and `MAINTAINX_API_KEY` evaluate as unset in this container's `process.env`—after merging, will you confirm/re-save both secrets in the AI Studio Secrets panel so we can execute the live MaintainX read + single idempotent write test?
