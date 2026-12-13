# Game Engine Implementation Audit

Generated: 2026-12-12T12:36:36.786Z

> Static AST inspection. This report does not execute tests, connect to the database, apply migrations, or prove runtime correctness.

## 1. Overview

- Engine source files: **29**
- API source files: **68**
- Engine service classes: **11**
- Concrete GameModule implementations: **0**
- Test files discovered: **5**
- Prisma models: **35**
- Prisma enums: **16**
- Findings: **29**

## 2. Engine command implementation map

| Command | References | Source locations |
|---|---:|---|
| `ABANDON_MATCH` | 0 | No executable reference detected |
| `CANCEL_MATCH` | 1 | `apps/api/src/games/engine/cancel-match.service.ts:93` |
| `CANCEL_TIMER` | 0 | No executable reference detected |
| `COMPLETE_PARTICIPANT` | 0 | No executable reference detected |
| `COMPLETE_ROUND` | 0 | No executable reference detected |
| `COMPLETE_TIMER` | 0 | No executable reference detected |
| `CREATE_MATCH` | 1 | `apps/api/src/games/engine/match-creation.service.ts:56` |
| `DISCONNECT_PARTICIPANT` | 1 | `apps/api/src/games/engine/participant-connection.service.ts:142` |
| `EXTEND_TIMER` | 0 | No executable reference detected |
| `JOIN_PARTICIPANT` | 0 | No executable reference detected |
| `PAUSE_TIMER` | 0 | No executable reference detected |
| `RECONNECT_PARTICIPANT` | 1 | `apps/api/src/games/engine/participant-connection.service.ts:143` |
| `RESUME_TIMER` | 0 | No executable reference detected |
| `SKIP_ROUND` | 0 | No executable reference detected |
| `START_MATCH` | 1 | `apps/api/src/games/engine/start-match.service.ts:64` |
| `START_ROUND` | 0 | No executable reference detected |
| `START_TIMER` | 0 | No executable reference detected |
| `SUBMIT_RESULTS` | 1 | `apps/api/src/games/engine/complete-match.service.ts:232` |

> A reference indicates usage, not proof that the full command lifecycle is implemented.

## 3. Match event producer map

| Event | References | Source locations |
|---|---:|---|
| `match.abandoned` | 0 | No executable reference detected |
| `match.cancelled` | 0 | No executable reference detected |
| `match.completed` | 0 | No executable reference detected |
| `match.created` | 0 | No executable reference detected |
| `match.started` | 0 | No executable reference detected |
| `participant.disconnected` | 0 | No executable reference detected |
| `participant.joined` | 0 | No executable reference detected |
| `participant.reconnected` | 0 | No executable reference detected |
| `result.recorded` | 0 | No executable reference detected |
| `round.ended` | 0 | No executable reference detected |
| `round.started` | 0 | No executable reference detected |

## 4. NestJS module registration

### apps/api/src/app.module.ts

- Providers: None detected
- Exports: None detected
- Empty array tokens: None detected

### apps/api/src/auth/auth.module.ts

- Providers: `AuthService`, `OAuthService`
- Exports: `AuthService`, `OAuthService`
- Empty array tokens: None detected

### apps/api/src/database/prisma.module.ts

- Providers: `PrismaService`
- Exports: `PrismaService`
- Empty array tokens: None detected

### apps/api/src/games/games.module.ts

- Providers: `OutboxDispatcherService`, `EventProcessingService`, `EventHandlerRegistry`, `MATCH_EVENT_HANDLERS`, `GamesService`, `ProcessedCommandService`, `EngineCommandService`, `MatchCreationService`, `StartMatchService`, `CompleteMatchService`, `CancelMatchService`, `ParticipantConnectionService`, `OutboxService`, `GAME_MODULES`, `GameModuleRegistry`
- Exports: `OutboxDispatcherService`, `GamesService`, `ProcessedCommandService`, `EngineCommandService`, `GameModuleRegistry`, `MatchCreationService`, `StartMatchService`, `CompleteMatchService`, `CancelMatchService`, `ParticipantConnectionService`, `OutboxService`, `EventProcessingService`, `EventHandlerRegistry`
- Empty array tokens: `MATCH_EVENT_HANDLERS`, `GAME_MODULES`

### apps/api/src/guests/guests.module.ts

- Providers: `GuestsService`, `ThrottlerGuard`
- Exports: `GuestsService`
- Empty array tokens: None detected

### apps/api/src/mail/mail.module.ts

- Providers: `MailService`
- Exports: `MailService`
- Empty array tokens: None detected

### apps/api/src/permissions/permissions.module.ts

- Providers: `PermissionsService`
- Exports: `PermissionsService`
- Empty array tokens: None detected

### apps/api/src/platform/players/player-identity.module.ts

- Providers: `PlayerIdentityService`
- Exports: `PlayerIdentityService`
- Empty array tokens: None detected

### apps/api/src/roles/roles.module.ts

- Providers: `RolesService`
- Exports: `RolesService`
- Empty array tokens: None detected

### apps/api/src/rooms/rooms.module.ts

- Providers: `RoomsService`
- Exports: `RoomsService`
- Empty array tokens: None detected

### apps/api/src/users/users.module.ts

- Providers: `UsersService`
- Exports: `UsersService`
- Empty array tokens: None detected

## 5. GameModule contract implementation

Required methods: `validateConfig`, `validateStart`, `createInitialState`, `onParticipantDisconnected`, `onParticipantReconnected`, `handleTimerExpiry`, `getFinalResults`, `restoreState`

No concrete implementations detected. This is a pending game-module task, not a failure of the shared engine.

## 6. Event handler discovery

No concrete handler files discovered.

The registry class alone does not process events. Concrete handlers must be registered and connected to the dispatcher.

## 7. Scheduler and recovery discovery

### Scheduler candidates
No scheduler candidates detected.

### Recovery candidates
No recovery-named files detected.

## 8. Test discovery and imported engine symbols

- `apps/api/test/event-processing.service.test.cjs`
- `apps/api/test/match-creation.service.test.cjs`
- `apps/api/test/outbox-dispatcher.service.test.cjs`
- `apps/api/test/outbox.service.test.cjs`
- `apps/api/test/processed-command.service.test.cjs`

### Imported symbols in tests


> Import discovery is not test coverage. Tests are not executed by this audit.

## 9. Prisma inventory

### Models
- `User`
- `AuthSession`
- `AuthIdentity`
- `EmailVerification`
- `PasswordResetToken`
- `Role`
- `Permission`
- `UserRole`
- `RolePermission`
- `GuestSession`
- `Game`
- `GameVersion`
- `GameRoom`
- `RoomPlayer`
- `GameRound`
- `Guess`
- `ChatMessage`
- `PointAccount`
- `PointTransaction`
- `Reward`
- `RewardRedemption`
- `TwitchEvent`
- `SiteSetting`
- `SiteContent`
- `MediaAsset`
- `AuditLog`
- `GameMatch`
- `ProcessedCommand`
- `MatchParticipant`
- `MatchRound`
- `MatchRoundResult`
- `OutboxEvent`
- `ProcessedEvent`
- `MatchTimer`
- `MatchTimerEvent`

### Enums
- `AuthProvider`
- `VerificationStatus`
- `RoomStatus`
- `GamePhase`
- `PointReason`
- `ChatSource`
- `MatchStatus`
- `ParticipantType`
- `ParticipantStatus`
- `MatchRoundStatus`
- `ProcessedCommandStatus`
- `OutboxStatus`
- `EventProcessingStatus`
- `TimerType`
- `TimerStatus`
- `MatchTimerEventType`

## 10. Findings

### CONFIRMED

- Event Processing: MATCH_EVENT_HANDLERS is registered with an empty array. No event handlers are registered. (`apps/api/src/games/games.module.ts`)
- Event Processing: No concrete event-handler source files were discovered.

### REVIEW

- Commands: No executable EngineCommandType.ABANDON_MATCH reference was detected.
- Commands: No executable EngineCommandType.JOIN_PARTICIPANT reference was detected.
- Commands: No executable EngineCommandType.COMPLETE_PARTICIPANT reference was detected.
- Commands: No executable EngineCommandType.START_ROUND reference was detected.
- Commands: No executable EngineCommandType.COMPLETE_ROUND reference was detected.
- Commands: No executable EngineCommandType.SKIP_ROUND reference was detected.
- Commands: No executable EngineCommandType.START_TIMER reference was detected.
- Commands: No executable EngineCommandType.PAUSE_TIMER reference was detected.
- Commands: No executable EngineCommandType.RESUME_TIMER reference was detected.
- Commands: No executable EngineCommandType.EXTEND_TIMER reference was detected.
- Commands: No executable EngineCommandType.COMPLETE_TIMER reference was detected.
- Commands: No executable EngineCommandType.CANCEL_TIMER reference was detected.
- Events: No executable MatchEventType reference was detected for match.created.
- Events: No executable MatchEventType reference was detected for match.started.
- Events: No executable MatchEventType reference was detected for match.completed.
- Events: No executable MatchEventType reference was detected for match.cancelled.
- Events: No executable MatchEventType reference was detected for match.abandoned.
- Events: No executable MatchEventType reference was detected for round.started.
- Events: No executable MatchEventType reference was detected for round.ended.
- Events: No executable MatchEventType reference was detected for participant.joined.
- Events: No executable MatchEventType reference was detected for participant.disconnected.
- Events: No executable MatchEventType reference was detected for participant.reconnected.
- Events: No executable MatchEventType reference was detected for result.recorded.
- Dependency Injection: Engine service PermanentHandlerFailure is not registered in GamesModule providers. (`apps/api/src/games/engine/outbox-dispatcher.service.ts`)
- Outbox: No scheduler mechanism was detected. Verify how OutboxDispatcherService is triggered.

### INTENTIONAL

- Game Modules: GAME_MODULES is empty. This is expected until concrete game modules are implemented. (`apps/api/src/games/games.module.ts`)
- Game Modules: No concrete classes implementing GameModule were discovered. Game modules are still pending.


## 11. Engine source inventory

- `apps/api/src/games/engine/cancel-match.service.ts` — 257 lines, 6584 bytes
- `apps/api/src/games/engine/command-hash.service.ts` — 77 lines, 1838 bytes
- `apps/api/src/games/engine/complete-match.service.ts` — 480 lines, 12916 bytes
- `apps/api/src/games/engine/contracts/command.types.ts` — 38 lines, 1115 bytes
- `apps/api/src/games/engine/contracts/engine.types.ts` — 67 lines, 1416 bytes
- `apps/api/src/games/engine/contracts/game-module.contract.ts` — 138 lines, 3492 bytes
- `apps/api/src/games/engine/contracts/index.ts` — 9 lines, 317 bytes
- `apps/api/src/games/engine/contracts/match.types.ts` — 46 lines, 1245 bytes
- `apps/api/src/games/engine/contracts/participant.types.ts` — 57 lines, 1144 bytes
- `apps/api/src/games/engine/contracts/processed-command.types.ts` — 53 lines, 1425 bytes
- `apps/api/src/games/engine/contracts/result.types.ts` — 81 lines, 1922 bytes
- `apps/api/src/games/engine/contracts/round.types.ts` — 51 lines, 1235 bytes
- `apps/api/src/games/engine/contracts/timer.types.ts` — 53 lines, 1006 bytes
- `apps/api/src/games/engine/engine-command.service.ts` — 50 lines, 1254 bytes
- `apps/api/src/games/engine/event-processing.service.ts` — 277 lines, 6932 bytes
- `apps/api/src/games/engine/events/event-handler.registry.ts` — 101 lines, 2344 bytes
- `apps/api/src/games/engine/events/event-handler.types.ts` — 25 lines, 600 bytes
- `apps/api/src/games/engine/events/event-processing.types.ts` — 52 lines, 1331 bytes
- `apps/api/src/games/engine/events/event.types.ts` — 26 lines, 812 bytes
- `apps/api/src/games/engine/events/index.ts` — 7 lines, 193 bytes
- `apps/api/src/games/engine/events/outbox.types.ts` — 35 lines, 967 bytes
- `apps/api/src/games/engine/game-module-context.factory.ts` — 96 lines, 2551 bytes
- `apps/api/src/games/engine/game-module.registry.ts` — 77 lines, 1737 bytes
- `apps/api/src/games/engine/match-creation.service.ts` — 307 lines, 8777 bytes
- `apps/api/src/games/engine/outbox-dispatcher.service.ts` — 235 lines, 6001 bytes
- `apps/api/src/games/engine/outbox.service.ts` — 307 lines, 8349 bytes
- `apps/api/src/games/engine/participant-connection.service.ts` — 401 lines, 10675 bytes
- `apps/api/src/games/engine/processed-command.service.ts` — 155 lines, 4286 bytes
- `apps/api/src/games/engine/start-match.service.ts` — 278 lines, 7846 bytes

## 12. Limitations

- AST references do not prove correct business behavior.
- Command orchestration may be implemented through shared services.
- Scheduler detection is heuristic and may miss external workers.
- Test imports do not prove assertions or coverage.
- Prisma inventory does not inspect the live database.
- Transaction safety, concurrency, authorization, and crash recovery require dedicated tests and code review.

