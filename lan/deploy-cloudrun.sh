#!/usr/bin/env bash
# Deploys the Sintricks game server to Google Cloud Run in Johannesburg.
# Run it from Google Cloud Shell:  bash sintricks/lan/deploy-cloudrun.sh
set -e
PROJECT="${PROJECT:-sintricks-c8bef}"
REGION="${REGION:-africa-south1}"
cd "$(dirname "$0")"
echo "Setting up project $PROJECT in $REGION (Johannesburg)…"
gcloud config set project "$PROJECT" >/dev/null
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
gcloud run deploy sintricks \
  --source . \
  --region "$REGION" \
  --allow-unauthenticated \
  --max-instances 1 \
  --min-instances 0 \
  --concurrency 50 \
  --timeout 3600 \
  --session-affinity \
  --cpu 1 --memory 512Mi \
  --quiet
URL=$(gcloud run services describe sintricks --region "$REGION" --format='value(status.url)')
echo ""
echo "  Sintricks is live at:  $URL"
echo "  Send that link to everyone who wants to play."
