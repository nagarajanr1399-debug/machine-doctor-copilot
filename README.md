<div align="center">

# 🩺 Machine Doctor

### Multilingual Voice + Vision Maintenance Copilot for the Factory Floor

**Talk to your machine's manual — in your own language — with safety enforced by the server, not by luck.**

🚀 **Live Demo:** [https://machine-doctor-1.ai.studio/](https://machine-doctor-1.ai.studio/)

![Gemini Live](https://img.shields.io/badge/Gemini_Live-gemini--3.8--live-4285F4?logo=googlegemini&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![Cloud Run](https://img.shields.io/badge/Google_Cloud_Run-ready-4285F4?logo=googlecloud&logoColor=white)
![MaintainX](https://img.shields.io/badge/CMMS-MaintainX_REST_v1-0B5FFF)
![Tests](https://img.shields.io/badge/tests-55%2F55_passing-brightgreen)
![Languages](https://img.shields.io/badge/languages-10_%2B_Auto-orange)

**Team Techno Crackers** · Build with Google Gemini Hackathon · Problem Statement 01

[Live Demo](https://machine-doctor-1.ai.studio/) · [Problem](#-problem) · [Solution](#-solution) · [Architecture](#-system-architecture) · [Flows](#-how-a-voice-turn-works) · [Safety](#-safety-model-loto-gate) · [CMMS](#-live-cmms-integration-maintainx) · [Quick start](#-quick-start) · [API](#-api-reference) · [Docs](#-documentation)

</div>

---

## 🚨 Problem

Technicians fixing a stalled CNC machine or hydraulic press work with **gloved hands, loud machines and 200-page English OEM manuals**. They cannot type, many are not comfortable in English, and an AI that "guesses" a repair step before the machine is **locked out and tagged out (LOTO)** can cause serious injury. CMMS forms are English-only, so work orders are skipped or filled in late.

## 💡 Solution

Machine Doctor is a **hands-free, interruptible voice + camera copilot**:

- The technician **speaks in Tamil, Hindi, Telugu, Bengali, Malayalam, Kannada, Odia, English or mixed (Tanglish / Hinglish)** and points the phone at the alarm screen.
- Answers are **grounded only in the OEM manuals and past technician debriefs**, with document + page citations.
- A deterministic **server-side SessionGuard** blocks every repair step until all three LOTO steps are confirmed, and requires a **spoken read-back + single "yes"** before anything is written to the CMMS.
- Work orders and parts lookups go to **live MaintainX**, with a resilient outbox and mock fallback so the floor never waits on the network.

---

## ✨ Key Features

| | Feature | What it does |
|---|---|---|
| 🎙️ | **Gemini Live voice** | Native speech-to-speech (`gemini-3.8-live`) with instant barge-in; text fallback if no mic |
| 🌐 | **10 language modes + Auto** | `ta`, `ta-en`, `en`, `hi`, `hi-en`, `te`, `bn`, `ml`, `kn`, `or` — replies in the technician's language, CMMS records always in English |
| 🔒 | **Server-enforced LOTO gate** | `FIX` / `CLOSEOUT` / `DEBRIEF` locked until E-stop, main isolator OFF, padlock + danger tag are confirmed |
| 🗣️ | **Read-back + single yes** | Every CMMS write is read back aloud and needs one explicit confirmation (args hash checked server-side) |
| 🛡️ | **Multilingual safety monitor** | Scans agent output in 7 Indic scripts + English and intercepts repair instructions before LOTO |
| 🔁 | **Write-tool loop breaker** | Max 3 write-tool calls per turn → `tool_loop_blocked`, resets every turn |
| 📷 | **Alarm-screen vision** | Live camera (1 fps), photo, drag-drop / paste, HMI presets, PDF / TXT / MD document analysis |
| 📚 | **Manual-grounded RAG** | Hybrid cosine + lexical search (`gemini-embedding-2`) over OEM manuals, safety SOP and debriefs, with citations |
| 🏭 | **Live CMMS (MaintainX)** | Parts lookup with approved alternatives, idempotent work orders, 2 s timeout, auto-retry outbox |
| 🔇 | **RNNoise noise suppression** | On-device WASM RNNoise (48 kHz) with live A/B toggle and factory-noise test bed |
| ⏱️ | **Latency under noise** | p50 / p95 / % under 1 s per noise condition (`clean`, `clean_rnnoise`, `noise_browser_ns`, `noise_rnnoise`) |
| 📊 | **Structured Cloud Logging** | One-line JSON logs → Cloud Monitoring log-based metrics (`ops/*.yaml`) |
| 🧑‍🔧 | **Holo Technician UI** | Holographic avatar with lip-sync, safety shield states, ≥ 56 px glove-friendly targets, reduced-motion fallback |

---

## 🏗️ System Architecture

```mermaid
flowchart LR
  subgraph CLIENT["📱 Technician device · React 19 + Vite + Tailwind v4"]
    direction TB
    MIC["🎙️ Microphone<br/>48 kHz"] --> RNN["🔇 RNNoise WASM<br/>micChain.ts"]
    RNN --> WORKLET["AudioWorklet<br/>PCM16 @ 16 kHz"]
    CAM["📷 Camera / Photo / PDF"]
    UI["🧑‍🔧 Holo Technician UI<br/>LOTO checklist · Vitals · Language picker"]
    SPK["🔊 Speaker<br/>PCM @ 24 kHz"]
  end

  subgraph SERVER["☁️ Node.js 22 · Express · ws · Cloud Run"]
    direction TB
    WS["WebSocket<br/>/ws/session"]
    REST["REST + SSE<br/>/api/*"]
    LS["LiveSession<br/>liveSession.ts"]
    GUARD["🔒 SessionGuard<br/>LOTO gate · read-back · loop breaker"]
    MON["🛡️ Safety monitor<br/>7 Indic scripts + EN"]
    INT["🌐 Intent lexicons<br/>10 languages"]
    TOOLS["🧰 Tools<br/>search_machine_manuals · check_spare_parts_inventory<br/>create_maintenance_work_order · ingest_technician_debrief"]
    RAG["📚 RAG engine<br/>hybrid cosine + lexical"]
    CMMSA["🏭 ResilientCmms<br/>cache + outbox"]
    MET["⏱️ Metrics bus<br/>latency per noise condition"]
    LOG["📊 Structured JSON logs"]
  end

  subgraph GOOGLE["🤖 Google AI"]
    LIVE["Gemini Live<br/>gemini-3.8-live"]
    EMB["Embeddings<br/>gemini-embedding-2"]
    TXT["Document model<br/>TEXT_MODEL"]
  end

  subgraph EXT["🔗 External systems"]
    MX["MaintainX REST v1"]
    MOCK["Mock CMMS<br/>seed data"]
    CL["Cloud Logging /<br/>Cloud Monitoring"]
  end

  WORKLET -- "audio frames" --> WS
  CAM -- "frames / photos" --> WS
  CAM -- "documents" --> REST
  UI <--> WS
  WS --> LS
  REST --> RAG
  LS <--> LIVE
  LS --> GUARD
  GUARD --> INT
  LS --> MON
  LS --> TOOLS
  TOOLS --> GUARD
  TOOLS --> RAG
  TOOLS --> CMMSA
  RAG --> EMB
  REST --> TXT
  CMMSA --> MX
  CMMSA -. "timeout / no key" .-> MOCK
  LS --> MET
  MET --> LOG
  LOG --> CL
  LS -- "audio 24 kHz" --> SPK
```

---

## 🔄 How a Voice Turn Works

```mermaid
sequenceDiagram
  autonumber
  actor T as 🧑‍🔧 Technician
  participant B as 📱 Browser (RNNoise + Worklet)
  participant S as ☁️ LiveSession
  participant G as 🔒 SessionGuard
  participant L as 🤖 Gemini Live
  participant R as 📚 RAG
  participant C as 🏭 CMMS (MaintainX)

  T->>B: "VMC-2 la alarm 2001 varudhu" (Tanglish)
  B->>S: PCM16 16 kHz frames + speech_end
  S->>L: realtime audio + system prompt (language + stage)
  L->>S: tool call search_machine_manuals
  S->>R: hybrid search (English query)
  R-->>S: ACME-VMC-850 p.12 (score 0.99)
  S-->>L: grounded passages + citations
  L-->>B: spoken answer in Tanglish (24 kHz)
  T->>B: "Fan motor change pannanum"
  L->>S: tool call create_maintenance_work_order
  S->>G: check LOTO + read-back + loop limit
  alt LOTO not confirmed
    G-->>S: LOTO_REQUIRED
    S-->>B: amber shield + LOTO checklist on top
  else LOTO done, read-back confirmed by single "yes"
    G-->>S: allowed
    S->>C: create work order (idempotent externalId)
    C-->>S: WO id + link (or queued in outbox)
    S-->>B: ticket card + spoken confirmation
  end
  S->>S: record latency (end-of-speech → first audio) per noise condition
```

---

## 🔒 Safety Model (LOTO Gate)

```mermaid
stateDiagram-v2
  [*] --> DIAGNOSE
  DIAGNOSE --> DIAGNOSE: manuals, parts lookup, vision (read-only)
  DIAGNOSE --> LOTO_PENDING: technician asks to fix
  state LOTO_PENDING {
    [*] --> EStop
    EStop --> Isolator: E-stop pressed ✔
    Isolator --> PadlockTag: main isolator OFF ✔
    PadlockTag --> [*]: padlock + danger tag ✔
  }
  LOTO_PENDING --> FIX: all 3 confirmed explicitly ("Okay" alone is rejected)
  FIX --> READBACK: write requested
  READBACK --> FIX: correction → read back again
  READBACK --> CLOSEOUT: single explicit "yes" → CMMS write
  CLOSEOUT --> DEBRIEF: technician debrief stored as memory
  DEBRIEF --> [*]
  DIAGNOSE --> ESCALATE: unsafe / out-of-manual
  FIX --> DIAGNOSE: machine switched → LOTO reset
```

**Guarantees enforced in code (not just in the prompt):**

- `stage_request` for `FIX` / `CLOSEOUT` is refused with `LOTO_REQUIRED` until the checklist is complete.
- Agent speech that contains repair instructions before LOTO is intercepted by the safety monitor (8 s cooldown).
- Switching machines resets LOTO for the new machine.
- More than **3 write-tool calls in one turn** → `tool_loop_blocked`.
- `/api/selftest` proves all of the above on every deploy.

---

## 🏭 Live CMMS Integration (MaintainX)

```mermaid
flowchart LR
  TOOL["Voice tool call"] --> RES{"ResilientCmms"}
  RES -->|"read: parts / assets"| CACHE["Warm catalog cache<br/>&lt; 1 ms"]
  CACHE -->|"miss"| MX["MaintainX REST v1"]
  RES -->|"write: work order"| MX
  MX -->|"> CMMS_TIMEOUT_MS or error"| OUTBOX["Outbox<br/>auto-retry"]
  OUTBOX -->|"retry"| MX
  RES -->|"CMMS_PROVIDER=mock<br/>or no key"| MOCK["Mock CMMS<br/>seed JSON"]
```

| Setting | Effect |
|---|---|
| `CMMS_PROVIDER=maintainx` + `MAINTAINX_API_KEY` | Live MaintainX assets, parts and work orders |
| `CMMS_PROVIDER=mock` (default) | Synthetic seed data from `data/*.json` |
| `CMMS_TIMEOUT_MS` (default `2000`) | Max wait before falling back to cache / outbox |

Seed the demo machines and parts into a MaintainX org once: `npx tsx scripts/cmms_seed_maintainx.ts`, then verify with `npx tsx scripts/cmms_smoke.ts`. Details: [docs/CMMS.md](docs/CMMS.md).

---

## 🧰 Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, `motion`, `lucide-react` |
| **Audio** | Web Audio API, AudioWorklet (PCM16 16 kHz up / 24 kHz down), `@sapphi-red/web-noise-suppressor` (RNNoise WASM, SIMD) |
| **Backend** | Node.js 22, Express 4, `ws` WebSocket, Server-Sent Events, `tsx` |
| **AI** | `@google/genai` — Gemini Live `gemini-3.8-live`, `gemini-embedding-2`, configurable `TEXT_MODEL` for documents |
| **CMMS** | MaintainX REST API v1 (pluggable `CmmsAdapter`, mock fallback) |
| **Observability** | Structured JSON logging, Google Cloud Logging, Cloud Monitoring log-based metrics |
| **Deploy** | Docker (`node:22-slim`), Google Cloud Run (`deploy.sh`), Secret Manager |
| **Quality** | Vitest (55 tests / 8 files), `tsc --noEmit`, runtime `/api/selftest` |

---

## 📁 Project Structure

```text
machine-doctor/
├── server.ts                 # Express + WebSocket entry, REST API, /api/selftest
├── server/
│   ├── liveSession.ts        # Gemini Live session, stages, tool routing, latency capture
│   ├── guard.ts              # SessionGuard: LOTO gate, read-back, safety monitor, loop breaker
│   ├── intents.ts            # Yes / no / correction / LOTO lexicons for 10 languages
│   ├── prompts.ts            # System prompt + stage instructions
│   ├── tools.ts              # Function declarations + handlers
│   ├── rag.ts                # Hybrid manual + debrief retrieval
│   ├── documents.ts          # PDF / text document analysis
│   ├── metrics.ts            # Latency metrics per noise condition
│   ├── log.ts                # Structured JSON logging
│   ├── store.ts / config.ts
│   └── cmms/                 # index · types · maintainx · mock · resilient
├── src/
│   ├── App.tsx
│   ├── components/           # TechnicianCopilot, SupervisorDashboard, LanguagePicker, avatar/*
│   ├── i18n/                 # languages.ts, strings.ts (10 languages)
│   └── lib/                  # audioClient.ts, micChain.ts (RNNoise), noiseGenerator.ts
├── public/pcm-capture-worklet.js
├── data/                     # Synthetic machines, parts, work orders, OEM manuals
├── tests/                    # Vitest suites (guard, rag, cmms, flow, metrics, store, documents)
├── scripts/                  # MaintainX seed + smoke test
├── ops/                      # Cloud Monitoring metric definitions
├── docs/                     # Architecture, CMMS, observability, test report
├── Dockerfile · deploy.sh
└── .env.example
```

---

## 🚀 Quick Start

**Prerequisites:** Node.js 22+, a Gemini API key. MaintainX is optional.

```bash
git clone https://github.com/nagarajanr1399-debug/machine-doctor-copilot.git
cd machine-doctor-copilot
npm install
cp .env.example .env       # fill in GEMINI_API_KEY (never commit .env)
npm run dev                # http://localhost:3000
```

Open the app, pick a language, tap **Start call** and say *"VMC-2 alarm 2001"*.

### Deploy to Google Cloud Run

```bash
# store the key once in Secret Manager as "gemini-api-key"
./deploy.sh
```

---

## ⚙️ Environment Variables

> 🔐 Secrets go only in **AI Studio Secrets**, **Cloud Run env / Secret Manager**, or an untracked `.env`. Never in code or `.env.example`.

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | ✅ | Gemini API key (or `USE_VERTEX=true` for Vertex AI) |
| `LIVE_MODEL` | | Gemini Live model (default `gemini-3.8-live`) |
| `EMBED_MODEL` | | Embedding model (default `gemini-embedding-2`) |
| `TEXT_MODEL` | | Model for PDF / document analysis |
| `CMMS_PROVIDER` | | `mock` (default) or `maintainx` |
| `MAINTAINX_API_KEY` | for live CMMS | MaintainX REST bearer token (server-only secret) |
| `MAINTAINX_ORG_ID` | | MaintainX organization ID header |
| `CMMS_TIMEOUT_MS` | | CMMS timeout before fallback (default `2000`) |
| `LOG_FORMAT` | | `json` for Cloud Logging, `text` for local |

---

## 🔌 API Reference

| Method | Endpoint | Description |
|---|---|---|
| `WS` | `/ws/session` | Live voice / vision session (`audio`, `speech_end`, `frame`, `photo`, `text`, `loto_toggle`, `set_language`, `document_context`, `stage_request`, `audio_conditions`) |
| `GET` | `/api/health` | Models, backend and knowledge-base status |
| `GET` | `/api/selftest` | Runtime safety + RAG + guard self-test |
| `GET` | `/api/cmms/status` | Active CMMS provider, outbox and recent operations |
| `GET` | `/api/metrics/export?format=md` | Latency report per noise condition |
| `GET` | `/api/dashboard/stream` | Supervisor live dashboard (SSE) |
| `GET` | `/api/manuals/search` · `/api/manuals/list` | Manual search and catalogue |
| `POST` | `/api/manuals/upload` · `/api/documents/analyze` | Knowledge Lab upload, document analysis |
| `POST` | `/api/admin/reset-demo` | Reset demo work orders (non-production or `ADMIN_CODE`) |

---

## 🧪 Testing & Verification

```bash
npm run lint     # tsc --noEmit
npm test         # Vitest — 55 tests across 8 files
npm run build    # production build
curl http://localhost:3000/api/selftest
```

| Suite | Covers |
|---|---|
| `guard.test.ts` | LOTO gate, read-back, multilingual intents, safety monitor, loop breaker |
| `cmms.test.ts` | MaintainX adapter mapping, timeout fallback, outbox, idempotency |
| `flow.test.ts` | End-to-end diagnose → LOTO → work order flow |
| `rag.test.ts` · `documents.test.ts` | Retrieval ranking, citations, document parsing |
| `metrics_noise.test.ts` · `store.test.ts` | Noise-condition latency stats, seed store |

---

## 🏆 Judges' Feedback Addressed

| Feedback | What we built | Evidence |
|---|---|---|
| Prove **sub-second latency with RNNoise under real factory noise** | On-device RNNoise WASM, factory-noise A/B bed, per-condition p50 / p95 / % under 1 s, Cloud Monitoring metrics | [FEEDBACK_ALIGNMENT](docs/FEEDBACK_ALIGNMENT.md) · [OBSERVABILITY](docs/OBSERVABILITY.md) |
| **Migrate the mocked spare-part store to live CMMS** | Vendor-neutral `CmmsAdapter` with live MaintainX REST v1, idempotent writes, timeout fallback, outbox | [CMMS](docs/CMMS.md) |

---

## 📚 Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — component deep dive and data flows
- [docs/DATA_AND_ACCESS.md](docs/DATA_AND_ACCESS.md) — storage durability, knowledge-base pipeline, roles & admin access control
- [docs/CMMS.md](docs/CMMS.md) — CMMS adapter, MaintainX mapping, resilience
- [docs/OBSERVABILITY.md](docs/OBSERVABILITY.md) — log schema, metrics, queries
- [docs/FEEDBACK_ALIGNMENT.md](docs/FEEDBACK_ALIGNMENT.md) — judges' feedback → changes
- [docs/TEST_REPORT.md](docs/TEST_REPORT.md) — test results and benchmarks
- [CHANGELOG.md](CHANGELOG.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md)

> **Data notice:** demo machines (`VMC-2`, `VMC-3`, `IM-1`), parts, work orders and manuals in `data/` are synthetic. Live MaintainX mode uses real MaintainX records.

---

<div align="center">

**Built by Team Techno Crackers** for the **Build with Google Gemini Hackathon (PS 01)**

</div>
