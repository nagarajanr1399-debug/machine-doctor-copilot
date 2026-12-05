#!/usr/bin/env bash
set -euo pipefail

LIVE_MODEL="${LIVE_MODEL:-gemini-3.8-live}"
EMBED_MODEL="${EMBED_MODEL:-gemini-embedding-2}"
DEMO_ACCESS_CODE="${DEMO_ACCESS_CODE:-}"
REGION="${GCP_LOCATION:-us-central1}"

gcloud run deploy machine-doctor \
  --source . \
  --region "$REGION" \
  --allow-unauthenticated \
  --min-instances 1 \
  --timeout 3600 \
  --session-affinity \
  --set-env-vars "LIVE_MODEL=${LIVE_MODEL},EMBED_MODEL=${EMBED_MODEL},DEMO_ACCESS_CODE=${DEMO_ACCESS_CODE}" \
  --set-secrets "GEMINI_API_KEY=gemini-api-key:latest"

SERVICE_URL="$(gcloud run services describe machine-doctor --region "$REGION" --format='value(status.url)')"
echo "Deployed Machine Doctor at: ${SERVICE_URL}"
