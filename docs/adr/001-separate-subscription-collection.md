# ADR 001: Separate `subscriptions` Collection Instead of User Arrays

## Context
Channels can have thousands or millions of subscribers, and StreamForge supports both free subscriptions (`tierLevel: 0`) and paid creator memberships (`tierLevel >= 1`) with lifecycle states (`active`, `past_due`, `canceled`, `expired`).

## Decision
Store subscriptions in a dedicated `subscriptions` collection (`src/models/subscription.model.js`) with `subscriber` and `channel` `ObjectId` references and a unique compound index `{ subscriber: 1, channel: 1 }`, rather than embedding subscriber/channel arrays inside `users`.

## Consequences
- Avoids MongoDB's 16 MB document size limit on popular channels.
- Supports membership state transitions, billing period tracking (`currentPeriodEnd`), and fast entitlement checks for `tier_locked` videos.
- Subscriber counts and `isSubscribed` flags will be computed via aggregation pipelines (`$lookup` / `$count`).
