# Machine Doctor — Architecture

This document explains how the pieces fit together. For a quick overview see the [README](../README.md).

## 1. Design principles

1. **Safety is enforced by code, not by the prompt.** The model can suggest; `SessionGuard` decides.
2. **Ground every answer.** Repairs come only from OEM manuals, the plant safety SOP and verified technician debriefs, with citations.
3. **The technician's language, English records.** Speech is in any of 10 modes; CMMS records are always English.
4. **Never block the floor on the network.** CMMS calls time out fast and fall back to cache and an outbox.
5. **Measure latency where it matters.** End-of-speech → first audio, split by noise condition.

## 2. Components

| Layer | Component | File(s) | Responsibility |
|---|---|---|---|
| Client | Technician Copilot | `src/components/TechnicianCopilot.tsx` | Call control, LOTO checklist, vision, ticket cards |
| Client | Holo Technician avatar | `src/components/avatar/*` | Listening / thinking / speaking / safety states, lip-sync from playback analyser |
| Client | Mic chain | `src/lib/micChain.ts`, `public/pcm-capture-worklet.js` | 48 kHz capture → RNNoise WASM → PCM16 16 kHz frames |
| Client | Audio playback | `src/lib/audioClient.ts` | 24 kHz PCM playback, barge-in |
| Client | i18n | `src/i18n/*`, `LanguagePicker.tsx` | 10 language modes + Auto |
| Server | HTTP / WS entry | `server.ts` | REST API, SSE dashboard, `/ws/session`, self-test |
| Server | Live session | `server/liveSession.ts` | Gemini Live connection, stage machine, tool routing, latency capture |
| Server | Guard | `server/guard.ts`, `server/intents.ts` | LOTO gate, read-back hash, multilingual intents, safety monitor, loop breaker |
| Server | Tools | `server/tools.ts` | `search_machine_manuals`, `check_spare_parts_inventory`, `create_maintenance_work_order`, `ingest_technician_debrief` |
| Server | Retrieval | `server/rag.ts`, `server/documents.ts` | Hybrid cosine + lexical search, document analysis |
| Server | CMMS | `server/cmms/*` | Vendor-neutral adapter, MaintainX, mock, resilient wrapper |
| Server | Observability | `server/metrics.ts`, `server/log.ts`, `ops/*.yaml` | Latency stats, JSON logs, log-based metrics |

## 3. Audio path and latency budget

```mermaid
flowchart LR
  A["Mic 48 kHz"] --> B["RNNoise WASM"] --> C["AudioWorklet<br/>downsample → PCM16 16 kHz"] --> D["WebSocket"] --> E["LiveSession"] --> F["Gemini Live"]
  F --> G["PCM 24 kHz"] --> H["Playback + AnalyserNode<br/>(avatar lip-sync, read-only)"]
```

Measured per turn: **end of speech → first reply audio**, plus model-only time, grouped by `clean`, `clean_rnnoise`, `noise_browser_ns`, `noise_rnnoise`. Exported at `/api/metrics/export?format=md` and as Cloud Monitoring distribution metrics.

## 4. Session stages

`DIAGNOSE → (LOTO) → FIX → CLOSEOUT → DEBRIEF`, with `ESCALATE` available from any stage.

- `DIAGNOSE` is read-only: manuals, parts, vision.
- `FIX`, `CLOSEOUT`, `DEBRIEF` require the 3-step LOTO checklist, confirmed explicitly per machine.
- Every write tool goes through read-back (arguments hashed) and a single explicit "yes" in any supported language.
- More than 3 write-tool calls in a turn returns `tool_loop_blocked`; counters reset on new user speech, text, photo or document.

## 5. CMMS resilience

```mermaid
sequenceDiagram
  participant T as Tool handler
  participant R as ResilientCmms
  participant M as MaintainX
  participant O as Outbox
  T->>R: createWorkOrder(externalId)
  R->>M: POST /workorders (timeout CMMS_TIMEOUT_MS)
  alt success
    M-->>R: id + link
    R-->>T: created
  else timeout / 5xx
    R->>O: enqueue (idempotent externalId)
    R-->>T: queued (spoken as "saved, syncing")
    O->>M: retry later
  end
```

## 6. Deployment

- Container: `Dockerfile` (`node:22-slim`, port 8080).
- Cloud Run: `deploy.sh` (min instances 1, session affinity, 3600 s timeout, secret `GEMINI_API_KEY` from Secret Manager).
- Add `CMMS_PROVIDER`, `MAINTAINX_API_KEY` (Secret Manager) and `LOG_FORMAT=json` for production.
