# Data, Storage & Access Control

This document explains where Machine Doctor stores every category of data, how the manual knowledge base is indexed, and how role-based access control protects administrative operations.

---

## Storage Inventory

| What | Where | Durable? | Notes |
| --- | --- | --- | --- |
| **OEM Manuals & Safety SOP** | `data/knowledge/*.md` | **Yes** (ships with code) | Bundled in the container image; read-only at runtime. |
| **Seed Machines & Parts** | `data/machines.json`, `data/spare_parts.json`, `data/work_orders_seed.json` | **Yes** (ships with code) | Used for demo/mock CMMS fallback and fleet metadata. |
| **Work Orders (Live CMMS)** | MaintainX REST API v1 (`CMMS_PROVIDER=maintainx`) | **Yes** (external system of record) | Durable across container restarts and redeploys. |
| **Work Orders (Local Mock)** | `data/runtime/work_orders.json` (`CMMS_PROVIDER=mock`) | **No** (ephemeral) | Stored on container disk; resets on restart/redeploy. |
| **CMMS Retry Outbox** | `data/runtime/cmms_outbox.json` | **No** (ephemeral) | Buffers failed MaintainX writes for automatic retry while the container is running. |
| **Session Metrics & Latency** | `data/runtime/metrics.json` | **No** (ephemeral) | Turn latency samples, noise breakdowns, and INR cost totals. |
| **Events, Debriefs & Escalations** | `data/runtime/events.json`, `debriefs.json`, `escalations.json` | **No** (ephemeral) | Live supervisor feed and technician close-out debriefs. |
| **Uploaded Manuals** | `data/runtime/uploaded_chunks.json` + in-memory RAG index | **No** (ephemeral · session-only) | Uploaded PDF/MD/TXT manuals are searchable immediately but reset on redeploy. |
| **Embedding Cache** | `.cache/embeddings.json` | **No** (ephemeral cache) | Rebuilt automatically from `data/knowledge` on cold start if absent. |
| **Admin Unlock Code (Browser)** | `sessionStorage` (`md_admin_code`) | **No** (browser tab only) | Cleared when the browser tab closes or when clicking **Admin unlocked** to lock. |

Inspect the live container storage state at any time via `GET /api/storage/info` (read-only, returns no secrets) or the **Data & Storage** panel inside the **Knowledge Lab** tab.

---

## Knowledge-Base Pipeline

```text
data/knowledge/*.md  ──▶  Page-aware chunking ([[PAGE n]] + alarm codes)
                                  │
                                  ▼
                      gemini-embedding-2 vectors
                                  │
                                  ▼
            In-memory hybrid index (cosine + lexical + alarm boost)
                     + local cache (.cache/embeddings.json)
```

1. **Bundled OEM manuals** (`ACME-VMC-850.md`, `APEX-IM-150.md`, `PLANT-SAFETY-SOP.md`, `DEBRIEF-SEED.md`) ship with the repository in `data/knowledge/`.
2. On startup, `RagEngine` parses page markers (`[[PAGE n]]`), machine IDs, and alarm codes into structured chunks.
3. Embeddings are computed with `gemini-embedding-2` and cached in `.cache/embeddings.json` so subsequent restarts avoid redundant embedding calls.
4. Queries with a known alarm code bypass the query-embedding round trip via deterministic alarm boost + lexical scoring; other queries reuse an in-memory query-embedding cache.
5. Admin-uploaded manuals (`POST /api/manuals/upload`) are parsed into page chunks, embedded, appended to the in-memory index, and written to `data/runtime/uploaded_chunks.json` (session-only; resets on redeploy).

---

## Roles & Access Control

| Role | Access | Enforcement |
| --- | --- | --- |
| **Technician** | Voice & vision copilot (`/ws/session`), LOTO checklist, manual & parts lookup, work order creation (LOTO + read-back gated), photo/PDF analysis (`POST /api/documents/analyze`). | Open on floor devices (optionally gated by `DEMO_ACCESS_CODE` on `/ws/session`); safety enforced server-side by `SessionGuard`. |
| **Supervisor** | **Read-only by default** on Control Room & Knowledge Lab: live KPIs, fleet machine tiles, noise latency charts, work order timeline, safety guard ticker, `METRICS.md` copy, JSON export, manual search, self-test. | No write actions enabled until unlocked; read endpoints never mutate state or return secrets. |
| **Admin** | Reset runtime work orders (`POST /api/admin/reset-demo` scope `workorders`), clear metrics (`scope: metrics`), and upload/index manuals (`POST /api/manuals/upload`). | Protected server-side by the `ADMIN_CODE` environment secret via the `x-admin-code` header (`401 Unauthorized` when missing or mismatched). Unlocked per browser tab via **Admin unlock** (`sessionStorage` only). |

> **Important:** `POST /api/documents/analyze` is intentionally **not** admin-gated so floor technicians can analyze alarm screen photos and PDFs uninterrupted.

---

## Production Next Step

Container disk on Cloud Run / AI Studio is ephemeral by design. For multi-instance durable production deployments:

- **Runtime data** (work orders fallback, sessions, latency metrics, debriefs, escalations, CMMS outbox): move from `data/runtime/*.json` to **Firestore** or **Cloud SQL (PostgreSQL)**.
- **Uploaded manuals & embedding artifacts**: store uploaded PDFs/Markdown files in **Google Cloud Storage** and index their chunks in a shared durable vector store (e.g., Cloud SQL `pgvector` or Firestore Vector Search).
