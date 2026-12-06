# ADR 003: Webhook Idempotency & Separate `watch_progress` Collection

## Context
1. Payment gateways (Razorpay/Stripe) may deliver duplicate webhook events on retries.
2. Tracking watch history as an array on `users` causes unbounded growth and makes resumable playback timestamps awkward.

## Decision
- **Webhook Idempotency:** Record processed events in `webhook_events` (`src/models/webhookEvent.model.js`) with a unique compound index `{ provider: 1, eventId: 1 }`.
- **Watch Progress:** Store playback state in `watch_progress` (`src/models/watchProgress.model.js`) with a unique compound index `{ user: 1, video: 1 }`, tracking `watchedSeconds`, `completed`, and `lastWatchedAt`.

## Consequences
- Replayed webhooks fail fast on the unique index and can safely return `200 OK` without re-applying billing mutations.
- Resumable playback updates cleanly via `findOneAndUpdate(..., { upsert: true })` without bloating user documents.
