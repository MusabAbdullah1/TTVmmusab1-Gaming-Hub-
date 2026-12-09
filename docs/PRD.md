# Product Requirements Document (PRD)
## TTVmmusab1 Gaming Hub — MVP

**Status:** Approved foundation  
**Product direction:** Independent multi-tenant platform with a dedicated TTVmmusab1 community space.  
**Primary launch game:** Draw & Guess.

## 1. Product vision
A browser-based interactive gaming hub where streamers host games and viewers participate from desktop or mobile. The platform combines live games, community chat, Twitch chat integration, points, leaderboards and rewards.

## 2. Goals
- Let a streamer create a room and invite viewers with a short code or link.
- Let guests join without creating an account.
- Run a complete real-time Draw & Guess round.
- Provide persistent accounts for users who choose to register later.
- Keep platform points separate from Twitch Channel Points.
- Establish tenant boundaries so other creators can use the platform in the future.

## 3. Non-goals for MVP
- Native mobile apps.
- Cash-equivalent points, cash-out or trading.
- User-created arbitrary games.
- Full subscription billing for other streamers.
- Cross-platform account linking beyond Twitch.
- Competitive ranked matchmaking across all channels.

## 4. User roles
- **Guest player:** joins with a display name and temporary guest identity.
- **Registered player:** persistent profile, points and history.
- **Streamer/host:** creates rooms, starts rounds, manages settings.
- **Moderator:** removes disruptive users and messages.
- **Platform admin:** manages tenants and platform-wide configuration.

## 5. Core user journeys
### Host
1. Sign in or enter creator dashboard.
2. Select their channel workspace.
3. Create a Draw & Guess room.
4. Configure round duration, max players and language.
5. Share room link/code on stream.
6. Start the round; server selects drawer and secret word.
7. Review results and leaderboard.

### Guest player
1. Open room link.
2. Choose display name.
3. Join room and see lobby.
4. Draw when selected, or submit guesses in chat.
5. Receive round result and points.
6. Optionally claim the guest profile by registering later (account-linking flow is a later MVP milestone).

## 6. Functional requirements
- FR-01: Rooms have unique short join codes and tenant ownership.
- FR-02: Guests can join without email or Twitch login.
- FR-03: Server enforces room capacity and valid room state.
- FR-04: Only the selected drawer can submit drawing events.
- FR-05: Drawing events are broadcast to room members in order.
- FR-06: The secret word is never sent to the drawer's audience payload.
- FR-07: Guess submissions are validated on the server.
- FR-08: Correct guesses award points once per player per round.
- FR-09: The drawer receives points based on participation/correct guesses, with configurable rules.
- FR-10: Round timer and phase transitions are server-authoritative.
- FR-11: Room chat supports rate limits, mute and moderation hooks.
- FR-12: Platform points are recorded in an immutable transaction ledger.
- FR-13: Twitch chat messages can be ingested and displayed with clear source attribution.
- FR-14: Twitch Channel Points redemptions may trigger configured platform actions, subject to broadcaster authorization.
- FR-15: Leaderboards support tenant-scoped weekly, monthly and all-time views.

## 7. Non-functional requirements
- Mobile-first responsive interface.
- Server-authoritative game state; clients are not trusted for score or timer.
- Tenant isolation on every tenant-owned query.
- Validate and rate-limit all socket events.
- Store only required guest identifiers; rotate/expire guest sessions.
- Use TLS in production and keep OAuth secrets server-side.
- Observability: structured logs, error tracking and room/game metrics.
- Database backups and documented restore procedure before public launch.

## 8. MVP acceptance criteria
- A host can create a room and copy a join link.
- At least 8 players can join one room in local/staging tests.
- Two browsers can see drawing strokes in near real time.
- Correct answer is accepted only once per player.
- A player cannot award points to themselves by sending client-side score events.
- A reconnecting player can rejoin the same active room using a valid session.
- A room can complete at least 3 consecutive rounds without manual server restart.
- Twitch integration is feature-flagged until OAuth/EventSub verification is complete.

## 9. Success metrics
- Room creation to first round start conversion.
- Median players per room.
- Completed rounds per session.
- Returning players (7-day).
- Chat messages and guesses per round.
- Reconnect rate and socket error rate.

## 10. Release stages
- Alpha: local development, host + guest, basic room and drawing.
- Closed beta: Twitch chat ingestion, moderation, point ledger and leaderboards.
- Public MVP: hardened guest sessions, monitoring, backups, abuse controls.
- SaaS expansion: tenant onboarding, plans, billing, creator customization.
