# Notes for Reviewer (Deviations & Disclosures)

1. **Runtime Stack**: Built with **Node.js 22 + TypeScript + Express + `ws` + React/Vite + Tailwind CSS v4** (matching the AI Studio full-stack applet environment) instead of Python 3.12 + FastAPI + vanilla HTML/JS.
2. **Gemini Backend & Model IDs**:
   - **Live Audio & Vision (`LIVE_MODEL`)**: `gemini-3.8-live` via Gemini API `v1beta` (or Vertex AI when `USE_VERTEX=true`).
   - **Document Analysis & Manual Extraction (`TEXT_MODEL`)**: `gemini-4-hydrogen` (override via `TEXT_MODEL` env var).
   - **Embeddings (`EMBED_MODEL`)**: `gemini-embedding-2`.
3. **Language Coverage & Beta Status**:
   - Supports 10 language modes (`ta`, `ta-en`, `en`, `hi`, `hi-en`, `te`, `bn`, `ml`, `kn`, `or`) + `Auto` mode based on Google's official Gemini Live API language list.
   - **Assamese** is intentionally omitted because it is not listed in Google's official Gemini Live API language table.
   - **Beta languages (`ml` Malayalam, `kn` Kannada, `or` Odia)** are marked `"Beta — verify before field use"` in the UI and have **not** been field-tested by the team; no accuracy numbers are claimed for them.
   - All `speechConfig.languageCode` assignments include automatic fallback to unset if rejected by a Live model/region.
4. **Persistence**: Uses in-memory state backed by **`data/runtime/*.json`** files (`work_orders.json`, `debriefs.json`, `events.json`, `escalations.json`, `metrics.json`, `uploaded_chunks.json`) rather than **Firestore**, so state survives server restarts without requiring GCP database provisioning in local preview.
5. **RAG Option A**: Uses page-chunked `[[PAGE n]]` markdown files plus user-uploaded PDF/MD/TXT manuals embedded with **`gemini-embedding-2`** and cached in `.cache/embeddings.json` + in-memory cosine/lexical hybrid search.
6. **Machine Vitals Honesty**: The Machine Vitals HUD renders `"—"` for any sensor/telemetry value not explicitly present in the active HMI simulator preset or extracted from the latest photo/document analysis; values are never invented.
7. **Browser Audio Capture**: Uses a real **`AudioWorkletProcessor`** (`public/pcm-capture-worklet.js`) downsampling to 16 kHz PCM16 in 32 ms chunks plus an `AnalyserNode` on the 24 kHz `Pcm24kPlayer` for 60 fps audio-reactive orb rendering.
8. **Unverified Items (to validate during field/video run)**:
   - Spoken ASR/TTS fluency for regional & Beta Indian languages under 70 dB factory floor noise.
   - Final production token billing rates (`server/config.ts` uses draft `USD_INR=88` rates).
