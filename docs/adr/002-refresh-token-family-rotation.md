# ADR 002: Refresh Token Family Rotation & Reuse Detection

## Context
Storing a single `refreshToken` string on the `users` document only supports one active session and cannot detect token theft/replay after rotation.

## Decision
Store refresh tokens in a dedicated `refresh_tokens` collection (`src/models/refreshToken.model.js`) storing only SHA-256 `tokenHash`, a `familyId` per login session, `isRevoked`, `replacedByTokenHash`, and a TTL index on `expiresAt`.

## Consequences
- Supports multi-device sessions and per-session or all-device logout.
- Presenting a previously revoked token allows revoking the entire `familyId` chain.
- MongoDB automatically purges expired session records via the TTL index.
