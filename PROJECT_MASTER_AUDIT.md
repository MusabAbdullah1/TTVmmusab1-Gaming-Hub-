# TTVmmusab1 Gaming Hub — Project Master Audit

- Audit date: 2026-12-14
- Status: Initial audit — pending completion of remaining sections.
- Purpose: The single source-based reference for current implementation, engineering quality, risks, approved decisions, and development roadmap.

## 1. Executive Summary

The project is a modular-monolith gaming platform consisting of:
- `apps/api`: NestJS backend.
- `apps/web`: Next.js frontend.
- `packages/database`: Prisma and PostgreSQL.

The backend contains substantial game-engine lifecycle infrastructure: match creation and lifecycle, participant connection handling, round lifecycle, timers, command idempotency, transactional Outbox, and event processing.

However, backend implementation does not yet mean the complete user experience is delivered. The reviewed room page still uses HTTP polling, does not invoke round lifecycle endpoints, and has no active Socket.IO client implementation. No active Socket.IO gateway was found in the reviewed API source.

This audit is incremental. Unreviewed areas are explicitly marked pending rather than assumed complete.

## 2. Audit Rules

- Current source code is the primary evidence.
- Old audit documents and compiled output are not proof of current implementation.
- Implemented, tested, and verified are separate statuses.
- Unit tests using mocks do not prove real PostgreSQL concurrency behavior.
- No application code or database changes are part of this audit.
- No migration may be applied without explicit approval.

Status definitions:
- **Implemented:** relevant source code was located and reviewed.
- **Tested:** an applicable automated test exists.
- **Verified:** behavior has evidence appropriate to the claim.
- **Partial:** some layers exist, but the end-to-end capability is incomplete.
- **Pending:** not reviewed sufficiently.
- **Not found:** targeted source search found no implementation in the inspected scope.

## 3. Repository Structure

### API areas
`auth`, `database`, `game-engine`, `game-modules`, `games`, `guests`, `mail`, `permissions`, `platform`, `realtime`, `roles`, `rooms`, `statistics`, `users`.

### Frontend routes
- forgot-password
- login
- play
- play/rooms/[code]
- profile
- register
- reset-password
- verify-email

### Database
Current migration directories observed:
- 20261211090000_baseline
- 20261211100000_add_match_history
- 20261211110000_enforce_match_round_result_integrity
- 20261212035539_add_processed_commands
- 20261212044117_add_game_versioning_and_match_versions
- 20261212090000_add_game_state_to_game_match
- 20261212103200_add_engine_events_and_timers
- 20261213102000_add_processed_command_claim_lease

Legacy migration:
- migrations-legacy/20261209014958_init

Full schema and migration reconciliation remains pending.

## 4. Approved Architecture

- Modular monolith with event-driven internal processing and Transactional Outbox.
- PostgreSQL is authoritative for match state and results.
- Socket.IO is a transport layer, not the source of truth.
- No Event Sourcing, Kafka/RabbitMQ, or microservices in the current architecture.
- GameModule owns game rules, validation, state proposals, and proposed results.
- Game Engine owns lifecycle transitions, transactions, persistence, timers, events, and idempotency.
- GameModule must not access or mutate the database directly.
- Game modules are independently versioned.

### Match and participant policy
- Guests can play.
- Guest results do not affect ratings, leaderboards, or season rankings.
- Guest history is stored separately; no guest recovery token or result transfer on registration.
- Account results can affect rankings.
- Account deletion should anonymize retained match history by nulling participant user IDs.
- Glicko-2 has been discussed but is NOT approved.
- Ties are allowed; ranking uses dense ranks: 1, 2, 2, 3, 4.
- CANCELLED and ABANDONED matches are excluded from rankings but retained.
- Result corrections should record actor, reason, time, old/new values, and avoid double-scoring.

### Statuses
- Match: CREATED, IN_PROGRESS, COMPLETED, CANCELLED, ABANDONED.
- Round: PENDING, IN_PROGRESS, COMPLETED, SKIPPED.
- Participant: ACTIVE, COMPLETED, WITHDRAWN, DISCONNECTED, CANCELLED.

## 5. Backend Findings

### 5.1 Bootstrap and modules

Observed:
- ScheduleModule is enabled.
- Prisma, Users, Guests, Rooms, Games, Permissions, Roles, and Auth modules are wired.
- Global ValidationPipe uses whitelist, forbidNonWhitelisted, and transform.
- CORS allows configured web origins and local development origins with credentials.
- API defaults to port 4000.
- Uploads are served under `/uploads/`.

Pending: complete bootstrap security and deployment review.

### 5.2 Authentication

Reviewed:
- auth.controller.ts
- auth.service.ts
- Auth DTOs and module wiring.

Implemented:
- Registration, login, email verification, resend verification, forgot/reset password, current user, and logout.
- Argon2id password hashing.
- SHA-256 hashes for verification, reset, and session tokens.
- 30-day sessions.
- Reset tokens expire after 30 minutes.
- Password reset revokes active sessions.
- Session cookie is HttpOnly, SameSite=Lax, Secure in production.

Risks requiring review:
- Whitespace-only display names may pass DTO validation before trimming.
- Explicit CSRF protection was not identified in the inspected paths.
- Rate limiting was not identified in the inspected auth source.
- Current-user requests update lastUsedAt and may cause write amplification.
- Session cleanup/rotation policy needs review.
- Malformed cookie decoding needs review.
- Email delivery failures can occur after database records have been committed.
- Account deletion and deactivation behavior needs review.

### 5.3 OAuth

Providers observed: Google, Twitch, Kick, TikTok.

Implemented:
- Login and account-linking flows.
- Signed state and nonce validation.
- Kick PKCE.
- AES-256-GCM encryption for provider tokens.
- Identity listing and unlink checks.
- No automatic account merge solely because provider email matches an existing account.

Risks:
- Fixed-name Kick PKCE cookie may collide across concurrent tabs.
- External fetches have no explicit timeout in reviewed code.
- Provider profile validation needs strengthening/review.
- Callback errors are generic; observability needs review.
- State expiry type validation could be stricter.
- Concurrent unlink operations may race.
- Token refresh behavior was not found in the reviewed file.
- OAuth test coverage remains pending.

### 5.4 Game modules and engine

Implemented:
- GameModule round proposal and validation contracts.
- Registry and manifest/version checks.
- Match creation and start services.
- StartRoundService, CompleteRoundService, SkipRoundService.
- RoundResultService.
- CompleteMatchService, CancelMatchService, AbandonMatchService.
- ParticipantConnectionService.
- TimerService and timer lifecycle services.

No concrete GameModule implementation was found in the inspected source repository. Contracts and registry exist, but actual playable modules require verification.

### 5.5 Match creation and start

MatchCreationService:
- Uses idempotent engine commands.
- Locks the room.
- Validates room state, host, enabled game, ready players, module version, manifest/config, participant limits, and account/guest identity.
- Rejects an existing active match.
- Creates match and participant snapshots transactionally.
- Enqueues MATCH_CREATED.

StartMatchService:
- Locks room then match.
- Validates host and match/module preconditions.
- Creates initial game state.
- Increments aggregate version and enqueues MATCH_STARTED.

Approved: StartMatch does not automatically start the first round. These are separate operations.

### 5.6 Round lifecycle

Implemented:
- StartRound validates host, match state, sequence, and GameModule proposal.
- GameModule may propose durationMs; Engine calculates authoritative endsAt.
- Duration is optional; rounds can start without a timer.
- Optional ROUND_TIMER starts in the same transaction as the round.
- CompleteRound delegates result persistence to RoundResultService.
- SkipRound marks the round SKIPPED and cancels its timers.
- Both completion and skip update game state, aggregate version, and Outbox transactionally.
- Completed rounds may contain no participant results.
- A following round can start when all previous rounds are COMPLETED or SKIPPED, no round is IN_PROGRESS, and numbering is sequential.
- Host-only authorization applies, including guest hosts.
- StartRound and CompleteRound lock room then match to serialize with host transfer.

RoundResultService:
- Validates round/match identity and status.
- Rejects duplicate/unknown participants.
- Validates score and placement bounds.
- Supports dense ranking with ties.
- Updates participant scores and creates round results.
- Completes the round, clears endsAt, records endedAt, and cancels round timers.

### 5.7 Match completion and participant connection

CompleteMatchService:
- Validates match, module/version/config, participant count, and proposed results.
- Requires one valid result per participant.
- Validates score and placement.
- Derives WIN/DRAW/LOSS.
- Cancels active timers.
- Persists participant results, summary, match completion, and MATCH_COMPLETED Outbox event transactionally.

Questions:
- Is match completion allowed while rounds remain incomplete?
- How should WITHDRAWN/CANCELLED participants be represented in final results?
- Add rollback, concurrency, and tie-ranking tests.

CancelMatchService and AbandonMatchService:
- Support host/system operations under defined status constraints.
- Update match and eligible participant statuses.
- Cancel timers where applicable.
- Persist corresponding Outbox events transactionally.

Concurrency concern: cancellation/abandonment appear to lock the match without the same room-then-match sequence used by round operations. Host-transfer serialization needs review.

ParticipantConnectionService:
- Disconnect/reconnect use engine commands.
- Validates participant ownership and state transitions.
- Calls GameModule hooks.
- Uses configurable reconnect grace period, default 60 seconds.
- Updates state/version, manages reconnect timers, and emits participant events transactionally.

### 5.8 Timers

Implemented:
- MATCH_TIMER, ROUND_TIMER, PLAYER_TIMER, RECONNECT_TIMER, CUSTOM_TIMER types.
- Timer start, pause, resume, extend, and cancel.
- Conditional database updates and timer transition records.
- Round timer cancellation on round completion/skip.
- Match timer cancellation on match completion/cancellation/abandonment.
- TimerScheduler runs every second and claims expired timers using database row locking/SKIP LOCKED.
- Expiry updates timer state and creates timer event plus Outbox event transactionally.

Pending design questions:
- Does startedAt represent the original start or latest resume?
- Can a timer be cancelled after endsAt but before scheduler completion?
- Does durationMs mean original duration or total duration after extensions?
- Add real PostgreSQL concurrency tests.

### 5.9 Commands and idempotency

Implemented:
- EngineCommandService uses ProcessedCommand and payload hashing.
- ProcessedCommand includes claim lease/recovery fields.
- PostgreSQL clock_timestamp() is approved for ProcessedCommand lease creation and recovery.
- Idempotency-Key must occur exactly once, be nonempty after trimming, and be no longer than 128 characters.
- Clients must reuse the same key for retries and never reuse it for another operation.

### 5.10 Outbox and event processing

Implemented:
- Idempotent Outbox enqueue by event ID and content validation.
- Outbox scheduler runs every second, batch size 20.
- Dispatcher claims supported event types.
- EventProcessingService uses handler/event claims, claim tokens, 30-second leases, max attempts, and stale-claim recovery.
- Retry/backoff defaults observed: 1 second initial, 60 seconds maximum, 5 attempts.
- Handler registry validates unique keys and supported event types.
- TimerExpiredEventHandler is registered in GamesModule.

Risks:
- Only TIMER_EXPIRED currently has a registered handler in inspected source.
- Events without registered handlers remain pending because dispatcher filters unsupported types.
- No lease renewal was found; handlers exceeding 30 seconds may be retried concurrently.
- Aggregate event ordering was not found in the reviewed claim logic.
- Existing tests mock SQL and do not prove database concurrency.

## 6. HTTP API

Confirmed:
- GET `/games`
- POST `/rooms/:code/start-round`
- POST `/rooms/:code/rounds/:roundId/complete`
- POST `/rooms/:code/rounds/:roundId/skip`

Round endpoints resolve PlayerIdentity and require Idempotency-Key.

Pending:
- Complete route inventory for all controllers.
- Confirm HTTP exposure for match creation/start/completion/cancel/abandon.
- Confirm timer and participant connection endpoints.
- Review route guards and authorization matrix.
- Verify frontend integration.

## 7. Realtime and Room UI

Source search found no active:
- WebSocketGateway
- SubscribeMessage
- WebSocketServer
- Socket.IO server connection/events
- Socket.IO client connection/listeners

Socket.IO dependencies exist, but dependencies do not establish implementation.

A legacy compiled `apps/api/test-dist/src/game.gateway.js` contains old gateway code. It is not evidence of active source implementation.

Room page:
`apps/web/app/play/rooms/[code]/page.tsx`

Observed:
- Loads room and current-player data over HTTP.
- Polls every 3 seconds.
- Supports copy code, leave room, kick player, and toggle ready.
- Does not call round lifecycle endpoints.
- Has no Socket.IO connection.
- Does not display round lifecycle UI.

Assessment: room experience is partial; realtime and round UI integration remain incomplete in inspected source.

## 8. Tests and Build Evidence

Test files observed:
- event-processing.service.test.cjs
- match-creation.service.test.cjs
- outbox-dispatcher.service.test.cjs
- outbox.service.test.cjs
- processed-command.service.test.cjs

Reviewed test scope:
- Match creation: success, account/guest creation, invalid config/settings, non-host, not-ready players, version mismatch, existing active match.
- Event processing: claims, processed/busy/exhausted states, stale lease recovery, ownership tokens, invalid inputs.
- Outbox dispatcher: success, retries, busy/exhausted, unsupported types, invalid payload, missing token, batching.
- Outbox service: initial enqueue idempotency and claim filtering cases reviewed.
- Processed command test file exists; detailed review pending.

Important limitations:
- Tests import compiled code from test-dist.
- Freshness of test-dist must be verified.
- No dedicated test files were found for round services, timers, complete/cancel/abandon match, participant connection, or OAuth.
- Mock-based tests do not prove real database concurrency.

API build succeeded after round endpoint changes and Idempotency-Key raw-header validation. `git diff --check` also succeeded before the latest checkpoint commit.

Full workspace build/test evidence remains pending.

## 9. Security, Reliability, and Performance

Positive findings:
- Argon2id password hashing.
- Hashed random session and reset tokens.
- HttpOnly/SameSite session cookies.
- OAuth state/nonce and Kick PKCE.
- Encrypted OAuth tokens.
- DTO validation.
- Transactional command and Outbox patterns.
- Database locking for scheduler claims.

Pending risks:
- Rate limiting and abuse controls.
- Full CSRF review.
- OAuth timeouts and callback observability.
- OAuth unlink race.
- Event lease renewal and ordering.
- Monitoring of pending Outbox events without handlers.
- Realtime implementation and polling scalability.
- Database concurrency and rollback tests.
- Frontend authorization and error handling.
- Production secrets, TLS, backups, migration operations, logging, and metrics.

## 10. Decisions Not Approved

- Glicko-2 is not approved.
- No database migration or database state change without explicit approval.
- No Event Sourcing, Kafka/RabbitMQ, or microservices by assumption.
- GameModule must not write directly to the database.
- Do not treat dependencies or legacy compiled output as active realtime implementation.
- Do not claim end-to-end completion based only on service/type existence.
- Do not merge the checkpoint branch into main without explicit approval.

## 11. Git Checkpoint and Protected Files

Last known checkpoint:
- Branch: `checkpoint/engine-work-2026-12-13`
- Remote: `origin`
- Last pushed commit: `9920d31 feat(api): expose round lifecycle room endpoints`

Last known local excluded files:
- `.vscode/settings.json`
- `apps/web/app/profile/page.backup.tsx`

Do not modify, stage, or commit these files. Do not print `.env` or expose secrets. Re-check Git status before future commit/push operations; the details above are historical until revalidated.

## 12. Prioritized Roadmap

### Phase 0 — Finish the audit
1. Complete Prisma schema and migration reconciliation.
2. Finish API route and authorization inventory.
3. Review remaining frontend pages and user flows.
4. Review remaining tests and build pipeline.
5. Complete security, performance, deployment, and observability review.
6. Document dependencies and acceptance criteria.

Exit: all major areas documented with evidence and unknowns clearly marked.

### Phase 1 — Stabilize engine correctness
1. Decide match completion rules for incomplete rounds and withdrawn/cancelled participants.
2. Review host-transfer lock ordering for cancel/abandon.
3. Define timer startedAt, expiry boundary, and extension semantics.
4. Decide Outbox handler coverage, unsupported-event policy, ordering, and lease renewal.
5. Add lifecycle unit tests and failure/rollback tests.
6. Add PostgreSQL integration tests for concurrency, idempotency, timers, and Outbox recovery.

Exit: lifecycle invariants and concurrency behavior are documented and tested.

### Phase 2 — Deliver a concrete game module
1. Select the first game module.
2. Implement rules and proposal hooks without database access.
3. Verify manifest/version/config behavior.
4. Add module and engine contract tests.

Exit: one game completes a full match through the approved boundary.

### Phase 3 — Complete API contracts
1. Finish route inventory and request/response/error contracts.
2. Expose required match, participant, and timer operations.
3. Verify account/guest ownership, host authorization, and idempotency.
4. Add API integration tests.

Exit: supported lifecycle operations are available through documented and tested APIs.

### Phase 4 — Realtime
1. Design Socket.IO gateway authentication and room membership.
2. Define event envelopes, authorization, reconnect/resync, and delivery semantics.
3. Broadcast persisted Outbox-backed changes.
4. Implement client connection and resynchronization.
5. Add security and load tests.

Exit: clients observe consistent room/match/round/timer changes without relying on frequent polling.

### Phase 5 — Frontend game experience
1. Complete room states and player actions.
2. Add match and round lifecycle UI.
3. Add server-authoritative timer display.
4. Add results, history, cancellation, and abandonment views.
5. Add responsive, accessible, reconnect-safe behavior.

Exit: users can play a supported game end to end.

### Phase 6 — Accounts, statistics, and rankings
1. Complete account and guest lifecycle behavior.
2. Implement match history and statistics.
3. Approve a rating algorithm before implementation.
4. Implement auditable corrections and safe recalculation if approved.
5. Add privacy, deletion, and anonymization tests.

Exit: history and ranking match approved policy.

### Phase 7 — Production readiness
1. Complete security controls and abuse protection.
2. Add logs, metrics, traces, and backlog alerts.
3. Verify backups, restore, and migration procedures.
4. Run performance/load tests.
5. Document deployment and incident operations.

Exit: production operations are repeatable, observable, and recoverable.

## 13. Remaining Audit Checklist

- [ ] Review remaining Prisma models, relations, constraints, indexes, and deletion policies.
- [ ] Reconcile schema with migration SQL without applying migrations.
- [ ] Finish Outbox and ProcessedCommand test review.
- [ ] Complete controller/route/guard inventory.
- [ ] Review remaining frontend pages and flows.
- [ ] Review statistics, users, guests, rooms, permissions, roles, mail, and platform services.
- [ ] Review package scripts and test-dist generation.
- [ ] Review configuration safely without exposing secrets.
- [ ] Verify workspace builds/tests.
- [ ] Finalize roadmap acceptance criteria and dependencies.

## 14. Change Log

- 2026-12-14: Initial source-based master audit created from reviewed implementation and approved decisions. No application source or database changes made.
