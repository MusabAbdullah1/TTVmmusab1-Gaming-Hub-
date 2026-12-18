# Game Engine - Unified Test Plan

## 1. Purpose and Scope

This document is the single execution plan for validating the TTVmmusab1 Gaming Hub Game Engine.

The objective is to validate the engine as an integrated lifecycle system, not merely test individual methods.

Testing has NOT started. This document defines the planned coverage, fixtures, execution phases, acceptance criteria, and known gaps.

### In scope

- Command validation, hashing, idempotency, and claim recovery.
- Match creation, start, cancellation, abandonment, and completion.
- Participant disconnect, reconnect, and reconnect expiry.
- Round start, completion, skipping, and result aggregation.
- Timer lifecycle, scheduling, expiration, and cancellation.
- Outbox persistence, dispatch, retries, and event processing.
- Game module registry and context construction.
- PostgreSQL transactions, locks, concurrency, rollback, and recovery.
- Integration between all the above components.

### Out of scope unless separately approved

- Production database testing.
- Building the first real playable game module.
- Frontend and Admin UI testing.
- External notification delivery or integrations not implemented in this engine.
- Implementing missing event consumers merely to make tests pass.
- Applying schema migrations or changing application behavior as part of test preparation.

## 2. Architectural Rules Under Test

The following boundaries are architectural acceptance criteria:

1. GameModule owns game-specific rules, validation, state proposals, and result proposals.
2. GameModule must not directly access or modify the database.
3. Game Engine owns lifecycle transitions, transactions, persistence, timers, events, and idempotency.
4. Match lifecycle operations must use the established locking order where applicable: room before match.
5. Command execution must use ProcessedCommandService through EngineCommandService for the nine currently integrated command services.
6. State changes and their corresponding Outbox records must be atomic.
7. Event delivery is at-least-once. Event handlers must therefore be idempotent.
8. Timer and event workers must tolerate concurrent workers and stale claims.
9. No test may depend on a real playable game module. Use a deterministic test-only GameModule.
10. Tests must not silently change the approved architecture or database schema.

## 3. Current Test Baseline

Existing test files:

- event-processing.service.test.cjs
- match-creation.service.test.cjs
- outbox-dispatcher.service.test.cjs
- outbox.service.test.cjs
- processed-command.service.test.cjs

Recorded baseline:

- 65 existing tests.
- 49 passed.
- 16 failed.

The recorded failures appear largely related to outdated mocks and changed transaction/query contracts. They must be classified before being treated as engine defects.

Known mock compatibility issues:

- EventProcessing tests: missing findFirst mock.
- MatchCreation tests: missing $queryRaw support and outdated constructor dependencies.
- Outbox tests: SQL assertions no longer match the current implementation.
- ProcessedCommand tests: missing transaction and processedCommand.create mocks.

Do not assume these failures are production defects. Re-run and classify them during the test migration phase.

Test infrastructure:

- Node.js built-in node:test and node:assert/strict.
- API test TypeScript configuration: apps/api/tsconfig.test.json.
- Test compilation output: apps/api/test-dist.
- Existing test command:
  - pnpm exec tsc -p apps/api/tsconfig.test.json
  - node --test apps/api/test/*.test.cjs

No separate test runner was identified.

## 4. Test Environment and Safety

Use only the approved local PostgreSQL database:

- Database: gaming_hub
- PostgreSQL local development instance.
- Prisma CLI version recorded: 6.19.3.

Before integration tests:

1. Verify the active database name without printing connection credentials.
2. Verify Prisma migration status.
3. Verify the test process is not configured for production or another database.
4. Use uniquely identifiable test records.
5. Keep test data isolated by a unique run identifier.
6. Never use broad TRUNCATE or indiscriminate table deletion.
7. Clean up only records created by the current test run, in dependency-safe order.
8. Do not expose DATABASE_URL, passwords, tokens, or other secrets in logs.

The existing local database currently has one Game record but no GameVersion, GameRoom, or GameMatch records. The existing Game record must not be modified or deleted by tests.

A test-only GameModule must be registered in the test application context. It must not be added to the production GAME_MODULES provider as part of this test plan.

## 5. Test Fixture Design

Create deterministic fixtures with a unique test-run prefix.

### 5.1 Test GameModule

The fake module should provide:

- Stable key and version.
- Valid manifest and configuration.
- Config validation.
- Start validation.
- Initial game state.
- Round start validation and initial state.
- Round completion validation and deterministic proposals.
- Round skip validation and deterministic state update.
- Disconnect and reconnect state updates.
- Participant forfeit handling.
- Timer expiry behavior.
- Final result proposals.
- Recovery behavior.

It must be deterministic: the same input must produce the same proposal.

It must not import Prisma or access persistence services.

Provide configurable behaviors for tests:

- Accept or reject validation.
- Return valid or invalid result proposals.
- Throw on selected hooks.
- Return round results on timer expiry.
- Return final results on reconnect expiry.
- Return each supported reconnect policy outcome.

### 5.2 Match Fixture

Create a match with:

- One test Game and published GameVersion.
- One GameRoom in LOBBY.
- A host RoomPlayer.
- Additional ready participants.
- A valid settings snapshot.
- A registered test GameModule.
- A unique test-run identifier.

Support account and guest participant fixtures.

### 5.3 Participant Fixture

Cover:

- ACCOUNT participant.
- GUEST participant.
- ACTIVE.
- COMPLETED.
- WITHDRAWN.
- DISCONNECTED.
- CANCELLED.

Use distinct user and guest identities. Do not rely on nullable identity combinations unless testing validation.

### 5.4 Round Fixture

Cover:

- PENDING.
- IN_PROGRESS.
- COMPLETED.
- SKIPPED.

Support multiple sequential rounds and round metadata.

### 5.5 Timer Fixture

Cover:

- SCHEDULED.
- RUNNING.
- PAUSED.
- COMPLETED.
- CANCELLED.

Cover all timer types:

- MATCH_TIMER.
- ROUND_TIMER.
- PLAYER_TIMER.
- RECONNECT_TIMER.
- CUSTOM_TIMER.

Use controlled timestamps wherever possible. For scheduler integration tests, use deliberately expired and future timestamps.

### 5.6 Command Fixture

Provide:

- Unique commandId for each logical operation.
- Stable command payload.
- Actor context for account, guest, and system commands.
- Same commandId and same payload for retry tests.
- Same commandId and different payload for conflict tests.

Never reuse a commandId for a different logical operation.

## 6. Unit Test Matrix

### 6.1 Command Hash and EngineCommandService

Validate:

- Same logical command produces the same SHA-256 hash.
- Object key order does not change the hash.
- Nested object key order does not change the hash.
- Array order changes the hash.
- Payload changes the hash.
- Command type changes the hash.
- Match ID changes the hash.
- Actor user ID changes the hash.
- Actor guest ID changes the hash.
- System context changes the hash.
- commandId and issuedAt do not affect the payload hash.
- Non-finite numbers are rejected.
- Undefined object properties are rejected.
- Undefined array entries are rejected.
- Unsupported object prototypes are rejected.
- Functions, symbols, bigint, and unsupported values are rejected.
- Null, booleans, strings, and finite numbers are handled correctly.
- Missing optional match and actor fields are tested explicitly.

Important investigation:

The hash input currently includes optional values such as command.matchId and actor IDs. Since canonicalize rejects undefined object properties, verify whether omitted optional properties are accepted or rejected. Do not change the implementation until the expected contract is confirmed.

EngineCommandService:

- Reject blank command IDs.
- Reject missing command types.
- Forward the correct ProcessedCommandRequest.
- Forward the original transaction callback.
- Return the ProcessedCommandService result.
- Propagate hashing and execution failures.

### 6.2 ProcessedCommandService

Validate:

- New command executes once.
- Completed duplicate returns the stored result.
- Same command ID with a different payload hash is rejected.
- Concurrent duplicate does not execute twice.
- Active claim returns the expected busy result.
- Expired PROCESSING claim can be recovered.
- Claim token ownership is enforced.
- Stale owner cannot complete a recovered claim.
- Stale owner cannot mark a recovered claim failed.
- Failed command follows the defined retry policy.
- COMPLETED cannot be converted to FAILED after successful transaction completion.
- Transaction rollback does not leave partial business state.
- Claim creation and recovery use PostgreSQL clock_timestamp() as approved.
- Lock expiry and claim token are handled atomically.

### 6.3 GameModuleRegistry and Context Factory

Registry:

- Valid module registration.
- Empty key rejected.
- Empty version rejected.
- Duplicate key/version rejected.
- Multiple versions for one key accepted.
- Missing key/version returns NotFoundException.
- Manifest enumeration is correct.
- Empty registry is supported.

Context factory:

- Correct match identity and configuration snapshot.
- Correct lifecycle timestamps and status.
- Correct participant identity, state, and score.
- Correct round identity and lifecycle.
- JSON object metadata retained.
- Null and non-object metadata normalized as specified.
- Null gameState preserved.
- Enum projections are correct.
- Returned context does not expose mutable persistence objects unexpectedly.

### 6.4 Match Creation

Validate:

- Successful match creation.
- Correct participant snapshots.
- Correct configuration and version snapshot.
- MATCH_CREATED Outbox record is created atomically.
- Non-host creation rejected.
- Non-ready participant rejected.
- Disabled game rejected.
- Missing current published version rejected.
- Module version mismatch rejected.
- Invalid configuration rejected.
- Non-object settings rejected.
- Participant count below/above manifest limits rejected.
- Invalid account/guest identity rejected.
- Active match conflict rejected.
- Room locking prevents concurrent duplicate creation.
- Duplicate command returns stored result.
- Outbox failure rolls back match and participants.

### 6.5 Start Match

Validate:

- Valid CREATED match starts.
- Only authorized host can start.
- Wrong match status rejected.
- Disabled or unavailable game rejected.
- Invalid participant state rejected.
- Module start validation failure rejected.
- Initial state is persisted.
- aggregateVersion increments correctly.
- MATCH_STARTED Outbox event is atomic with the state transition.
- Concurrent starts produce one successful transition.
- Duplicate command returns the original result.
- Failure rolls back all writes.

### 6.6 Match Cancellation and Abandonment

Cancellation:

- Host cancellation.
- Authorized system cancellation.
- Unauthorized actor rejected.
- CREATED cancellation.
- IN_PROGRESS cancellation.
- Invalid terminal-state cancellation rejected.
- Active/disconnected participants become CANCELLED.
- Active timers are cancelled.
- MATCH_CANCELLED event is persisted.
- Duplicate command is safe.
- Concurrent lifecycle transition is serialized.

Abandonment:

- Authorized system/actor behavior.
- CREATED and IN_PROGRESS cases as specified.
- Invalid terminal-state abandonment rejected.
- Active/disconnected participants become WITHDRAWN.
- Timers are cancelled.
- MATCH_ABANDONED event is persisted.
- Duplicate command is safe.
- Concurrent lifecycle transition is serialized.

Investigate room/host transfer serialization. Cancellation and abandonment currently require explicit tests for their match-only locking behavior against room-level host changes. Treat this as a design question until a reproducible race or violated invariant is demonstrated.

### 6.7 Match Completion and Results

Validate:

- Successful module final result proposal.
- Exactly one result per required participant.
- Duplicate participant result rejected.
- Unknown participant rejected.
- Missing participant result rejected according to the confirmed contract.
- Score must fit signed 32-bit integer range.
- Placement must be positive and valid.
- Dense ranking and ties are handled correctly.
- WIN, LOSS, and DRAW are derived consistently.
- Final participant scores and placements are persisted.
- Match becomes COMPLETED.
- Timers are cancelled.
- MATCH_COMPLETED event is atomic with completion.
- Duplicate submission returns stored result.
- Module exception rolls back completion.
- Invalid result proposal rolls back completion.
- Concurrent completion attempts cannot persist conflicting results.

Open contract questions to resolve before asserting behavior:

- Must every round be COMPLETED or SKIPPED before match completion?
- How are WITHDRAWN and CANCELLED participants represented in final results?
- Are tied placements required to use dense ranking in final match results, as in round results?

### 6.8 Round Lifecycle

StartRoundService:

- Correct next round number.
- Host authorization.
- Match must be IN_PROGRESS.
- No overlapping active round.
- Module validation and initial-state proposal.
- Valid duration boundaries.
- Optional ROUND_TIMER created in the same transaction.
- ROUND_STARTED event is atomic.
- aggregateVersion increments.
- Concurrent round starts are serialized.

CompleteRoundService:

- Exactly one active round.
- Host authorization.
- Module completion validation.
- Module completion proposal.
- RoundResultService integration.
- State update and ROUND_ENDED event are atomic.
- Invalid proposal rolls back.

SkipRoundService:

- Host authorization.
- Active round required.
- Module skip validation.
- Round becomes SKIPPED.
- Round timers cancelled.
- State and aggregateVersion updated.
- ROUND_SKIPPED event is atomic.
- Invalid proposal rolls back.

### 6.9 RoundResultService

Validate:

- Correct round and match ownership.
- Round must be IN_PROGRESS.
- Participant IDs must belong to the match.
- Duplicate participant IDs rejected.
- scoreDelta signed 32-bit boundaries.
- Placement positive and valid.
- Dense ranking and ties.
- Winner derivation.
- Final score accumulation.
- Optimistic aggregate/state update behavior.
- MatchRoundResult persistence.
- Round completion timestamps and status.
- Timer cancellation.
- Metadata merge behavior.
- Transaction rollback on result persistence failure.

### 6.10 Participant Connection

Disconnect:

- Valid participant disconnect.
- Invalid actor rejected.
- Repeated disconnect behavior.
- Match must be IN_PROGRESS.
- GameModule disconnect hook.
- Grace period calculation.
- RECONNECT_TIMER creation.
- Participant state, gameState, aggregateVersion, and event are atomic.

Reconnect:

- Valid reconnect before expiry.
- Reconnect after expiry rejected or handled by defined policy.
- Wrong identity rejected.
- Repeated reconnect behavior.
- GameModule reconnect hook.
- Reconnect timer cancellation.
- State update and event are atomic.

Expiry:

- CONTINUE policy.
- FORFEIT policy.
- CANCEL_MATCH policy.
- Forfeit result proposal.
- Forfeit finalResults path.
- Participant and match state consistency.

### 6.11 TimerService

Start:

- Valid duration.
- Invalid zero, negative, unsafe, or excessive duration rejected.
- Timer type-specific ownership validation.
- ROUND_TIMER must reference a round in the same match.
- Correct match status.
- Correct initial timestamps and state.
- Timer creation and event creation are atomic.

Pause:

- RUNNING timer pauses.
- Remaining time calculation.
- Expired timer rejected.
- Wrong state rejected.
- Conditional update protects against races.
- PAUSED event is atomic.

Resume:

- PAUSED timer resumes.
- Remaining time is applied to new endsAt.
- Invalid or empty remaining time rejected.
- Conditional update protects against races.
- RESUMED event is atomic.
- Verify whether startedAt means original start or latest resume time.

Extend:

- RUNNING extension.
- PAUSED extension.
- Duration limit enforcement.
- Expired RUNNING timer rejected.
- Invalid remaining time rejected.
- EXTENDED event is atomic.
- Race against scheduler is safe.

Cancel:

- SCHEDULED, RUNNING, and PAUSED cancellation.
- Terminal states rejected.
- Conditional state update.
- Correct remainingMs.
- CANCELLED event is atomic.
- Test cancellation after endsAt but before scheduler processing.

### 6.12 MatchTimerLifecycleService

Validate:

- Cancels SCHEDULED, RUNNING, and PAUSED timers.
- Leaves COMPLETED and CANCELLED timers unchanged.
- RUNNING remainingMs calculated from endsAt and occurredAt.
- PAUSED remainingMs retained.
- SCHEDULED remainingMs behavior verified.
- Every cancellation creates a CANCELLED timer event.
- Correct MATCH_COMPLETED, MATCH_CANCELLED, and MATCH_ABANDONED reason.
- Conditional update conflict throws.
- Failure on one timer rolls back the whole parent transaction.
- No active timers returns zero.

### 6.13 TimerSchedulerService

Validate:

- Expired timer discovery.
- Future timers ignored.
- Only IN_PROGRESS matches processed.
- Match lock acquisition order.
- FOR UPDATE SKIP LOCKED behavior.
- Timer row SKIP LOCKED behavior.
- Batch limit.
- Expiry ordering.
- Aggregate version increment.
- Timer COMPLETED transition.
- MatchTimerEvent creation.
- TIMER_EXPIRED Outbox creation.
- All changes commit atomically.
- Any failure rolls back the entire transaction.
- Concurrent scheduler workers do not process the same timer.
- Race against pause, extend, and cancel.
- No overlapping local cycle.
- Shutdown waits for in-flight cycle and prevents new work.

### 6.14 TimerExpiredEventHandler

Validate:

- Correct event envelope.
- Missing match/timer.
- Match not IN_PROGRESS.
- Timer not COMPLETED.
- Inconsistent timer/event payload.
- Expiry timestamp validation.
- Duplicate event delivery.
- Module hook success and failure.
- General timer expiry state update.
- Round result proposal path.
- Reconnect CONTINUE, FORFEIT, and CANCEL_MATCH.
- Final-results forfeit path.
- Event/state/outbox transaction consistency.
- Handler failure is recoverable through event processing.
- A repeated delivery does not duplicate effects.

### 6.15 OutboxService

Validate:

- New event creation.
- eventId idempotency.
- Same event content accepted.
- Different content under same eventId rejected.
- Event version mismatch rejected.
- Due PENDING event claiming.
- Stale PROCESSING recovery.
- Unsupported types excluded from claim.
- No supported types means no claims.
- SKIP LOCKED.
- Attempt counter increment.
- Batch and lease validation.
- Processed update requires matching lock token.
- Failure update requires ownership.
- Retry delay calculation and maximum delay.
- Error truncation.
- Exhausted events are not retried.
- Claim and update atomicity.

### 6.16 EventProcessingService

Validate:

- New claim.
- Already processed result.
- Active claim returns BUSY.
- Expired claim recovery.
- Exhausted attempt handling.
- Claim token ownership.
- Stale owner cannot complete or fail.
- Error truncation.
- Invalid event and handler identifiers.
- Lock duration validation.
- Maximum attempt validation.
- Claim and completion timestamps.
- Concurrent workers cannot own the same active claim.

### 6.17 EventHandlerRegistry and OutboxDispatcherService

Registry:

- Unique handler keys.
- Non-empty key.
- At least one supported event type.
- No duplicate event types.
- Unknown event types rejected.
- Multiple handlers for one event type.
- Stable registration and retrieval behavior.

Dispatcher:

- Correct handler receives event envelope.
- Correct claim context is passed.
- Already processed handler skipped.
- Busy claim handled.
- Exhausted handler permanently failed.
- Handler exception recorded.
- Retry scheduled.
- Invalid payload handled.
- Missing claim token does not produce unsafe failure update.
- Unsupported event types are not claimed.
- Empty registry does not claim events.
- Batch size and supported types respected.
- Multiple handlers for one event type are independently processed.

## 7. Integration Test Matrix

Integration tests must use the real local PostgreSQL database and Prisma transaction behavior.

### 7.1 Command and Transaction Integration

- Execute a new command and persist its ProcessedCommand record.
- Retry the same command and verify no duplicate state changes.
- Reuse commandId with changed payload and verify rejection.
- Run two concurrent identical commands.
- Force an exception after partial writes and verify complete rollback.
- Recover an expired claim and verify stale claim token rejection.
- Verify successful business transaction and command completion are consistent.

### 7.2 Match Lifecycle Integration

- Create match from a valid room.
- Start match.
- Start and complete a round.
- Complete match.
- Verify all persisted snapshots, statuses, timestamps, results, aggregate versions, and Outbox events.

Separate integration flows:

- Create then cancel.
- Create then abandon.
- Start then cancel.
- Disconnect then reconnect.
- Disconnect then expire under each reconnect policy.

### 7.3 Timer Integration

- Start, pause, resume, extend, and cancel.
- Start round with timer in the same transaction.
- Complete or skip round and verify timer cancellation.
- Complete/cancel/abandon match and verify all active timers cancelled.
- Expire timer through scheduler and verify event/outbox records.
- Deliver TIMER_EXPIRED and verify module state transition.

### 7.4 Outbox Integration

- Persist event with business transition.
- Dispatch to registered handler.
- Verify ProcessedEvent and Outbox status.
- Simulate handler failure and retry.
- Simulate worker crash after claim.
- Recover stale claim.
- Verify duplicate delivery is harmless.
- Verify unsupported event remains unclaimed.

## 8. PostgreSQL Concurrency and Recovery Tests

These tests require separate database connections or independent Prisma transactions.

Test the following races:

1. Two concurrent CREATE_MATCH commands for one room.
2. Two concurrent START_MATCH commands.
3. Two concurrent START_ROUND commands.
4. COMPLETE_ROUND versus SKIP_ROUND.
5. COMPLETE_MATCH versus CANCEL_MATCH.
6. Disconnect versus reconnect.
7. Timer pause versus scheduler expiry.
8. Timer extend versus scheduler expiry.
9. Timer cancel versus scheduler expiry.
10. Two timer scheduler workers claiming the same expired batch.
11. Two Outbox workers claiming the same event.
12. Two EventProcessing workers claiming the same event/handler.
13. Expired ProcessedCommand claim recovery versus original owner completion.
14. Expired EventProcessing claim recovery versus stale handler completion.

For every race, assert:

- No duplicate logical operation.
- No invalid state transition.
- No lost update.
- No stale owner can mutate a recovered claim.
- No partial transaction.
- No duplicate result or timer event where uniqueness/idempotency is required.
- Final state satisfies all relevant invariants.

Use bounded timeouts. A concurrency test must fail clearly rather than hang indefinitely.

## 9. Event Coverage and Known Implementation Gap

The currently registered GamesModule handler list contains TimerExpiredEventHandler only.

The following event types are produced or defined but do not currently have registered consumers in the reviewed GamesModule:

- MATCH_CREATED
- MATCH_STARTED
- MATCH_COMPLETED
- MATCH_CANCELLED
- MATCH_ABANDONED
- ROUND_STARTED
- ROUND_ENDED
- ROUND_SKIPPED
- PARTICIPANT_JOINED
- PARTICIPANT_DISCONNECTED
- PARTICIPANT_RECONNECTED
- RESULT_RECORDED

This does not mean event production is missing. It means delivery to additional consumers is not implemented in the current registration.

Tests must verify that unsupported events remain safely pending and are not falsely marked processed.

Do not invent notification or integration handlers as part of this test plan.

## 10. Explicit Design Questions and Potential Gaps

These are investigation items, not confirmed defects:

1. Optional undefined command fields may be rejected by canonicalize.
2. TimerService.resume resets startedAt; confirm its intended meaning.
3. Timer durationMs semantics after pause/resume/extend need explicit assertions.
4. Timer cancellation after endsAt but before scheduler processing needs a defined expected outcome.
5. Match completion requirements for unfinished rounds need confirmation.
6. Final result handling for WITHDRAWN/CANCELLED participants needs confirmation.
7. Host transfer race against cancellation/abandonment needs verification.
8. Outbox aggregate ordering is not currently enforced in the reviewed implementation.
9. EventProcessing and Outbox claims have finite leases and no observed lease renewal; test handlers that exceed the lease.
10. Long-running handlers may overlap after lease expiry; verify idempotency and stale claim protection.
11. GameModule recovery behavior needs explicit integration coverage.
12. Runtime GAME_MODULES is currently empty; production game availability is therefore separate from engine correctness.
13. Result correction types exist in contracts, but no corresponding implementation was found in the reviewed games source.
14. Timer command enum values exist in contracts, while TimerService exposes direct operations; confirm whether external timer commands are intended to be supported.

Resolve contract questions with explicit expected behavior before writing assertions. Do not silently turn an open question into an implementation requirement.

## 11. Test Execution Phases

### Phase 0 - Environment Safety

- Confirm local database identity.
- Confirm migration status.
- Confirm test configuration.
- Confirm no production credentials or targets are used.
- Establish unique test-run prefix and cleanup strategy.

### Phase 1 - Existing Test Repair

- Compile current test TypeScript.
- Run existing 65 tests.
- Classify every failure.
- Update outdated mocks and SQL assertions to match current service contracts.
- Preserve tests that still express valid behavior.
- Do not weaken assertions simply to make tests pass.

### Phase 2 - Unit Coverage

Implement unit coverage for:

- Command hash and EngineCommandService.
- Registry and context factory.
- Match and round services.
- Participant connection.
- Timer services and handler.
- Outbox and event processing.
- Result validation.

Use deterministic clocks and IDs where feasible.

### Phase 3 - PostgreSQL Integration

Implement integration coverage for:

- Command idempotency.
- Match lifecycle.
- Round lifecycle and results.
- Participant reconnect flow.
- Timer transactions.
- Outbox dispatch and event claims.

### Phase 4 - Concurrency and Recovery

Run the dedicated races and recovery tests in Section 8.

Repeat concurrency tests enough times to expose nondeterministic failures. Record reproducible failures and database state.

### Phase 5 - Full Regression

Run:

- Test TypeScript compilation.
- All unit tests.
- All PostgreSQL integration tests.
- All concurrency tests.
- API production TypeScript build.

Record exact commands, totals, failures, and environment identity.

## 12. Acceptance Criteria

The engine is considered validated only when:

1. All existing tests are either repaired or explicitly classified as obsolete with justification.
2. All planned unit tests pass.
3. All required PostgreSQL integration tests pass.
4. All required concurrency and recovery tests pass.
5. No test leaves partial state after a failed transaction.
6. Idempotency is verified under sequential and concurrent retries.
7. Timer and Outbox workers demonstrate safe multi-worker behavior.
8. All lifecycle transitions preserve participant, round, timer, and event consistency.
9. No unresolved critical design question is silently ignored.
10. The API TypeScript build succeeds.
11. Test data cleanup is verified.
12. Results and known limitations are documented.

A passing unit suite alone is not sufficient to declare the engine complete.

## 13. Test Organization Proposal

Keep the existing Node test runner unless a separate runner is explicitly approved.

Suggested test grouping:

- command-hash.service.test.cjs
- engine-command.service.test.cjs
- game-module.registry.test.cjs
- game-module-context.factory.test.cjs
- match-creation.service.test.cjs
- match-lifecycle.service.test.cjs
- round-lifecycle.service.test.cjs
- round-result.service.test.cjs
- participant-connection.service.test.cjs
- timer.service.test.cjs
- timer-scheduler.service.test.cjs
- timer-expired-event.handler.test.cjs
- match-timer-lifecycle.service.test.cjs
- processed-command.service.test.cjs
- event-processing.service.test.cjs
- outbox.service.test.cjs
- outbox-dispatcher.service.test.cjs
- engine.integration.test.cjs
- engine.concurrency.test.cjs

This is a grouping proposal, not a requirement to create one file per class. Combine tests where shared fixtures and lifecycle behavior make the suite clearer.

## 14. Completion Record

Fill this section only after the corresponding work is actually completed.

| Phase | Status | Evidence |
|---|---|---|
| Environment safety | NOT STARTED | |
| Existing test repair | NOT STARTED | |
| Unit coverage | NOT STARTED | |
| PostgreSQL integration | NOT STARTED | |
| Concurrency and recovery | NOT STARTED | |
| Full regression | NOT STARTED | |
| Cleanup verification | NOT STARTED | |

### Final result

- Total tests:
- Passed:
- Failed:
- Skipped:
- Build result:
- Database:
- Test run identifier:
- Known limitations:
- Remaining defects:
- Approval to proceed with engine completion:

---

End of plan.
