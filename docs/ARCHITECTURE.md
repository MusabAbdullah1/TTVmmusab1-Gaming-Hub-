# Architecture

## Initial deployment shape
Use a modular monolith: one NestJS API application with clear modules (identity, tenants, rooms, game, chat, points, Twitch, moderation). Socket.IO gateway shares application services and authoritative game rules. PostgreSQL is the source of truth for accounts, tenants, rooms, transactions and results. Redis stores short-lived presence, socket-to-player mappings, room timers and rate-limit counters.

## Trust boundaries
- Browser: untrusted; may send drawing strokes and guesses only.
- API: authenticates/validates every command and checks room membership.
- Game service: owns phase, drawer, secret word, timer and scoring.
- Twitch adapter: verifies EventSub signatures and maps events to internal domain events.
- Database: durable source of truth for balances and results.

## Realtime events (initial contract)
Client -> server:
- `room:join` { roomCode, displayName, guestToken? }
- `room:leave` {}
- `game:draw` { roundId, points[], color, width }
- `game:guess` { roundId, text }
- `host:start-round` {}

Server -> client:
- `room:snapshot` { room, players, phase }
- `game:round-started` { roundId, drawerPlayerId, maskedWord, endsAt }
- `game:draw` { roundId, playerId, points[], color, width }
- `game:correct-guess` { playerId, displayName, pointsAwarded }
- `game:round-ended` { answer, standings }
- `chat:message` { id, source, displayName, text, createdAt }

Never include the secret answer in `room:snapshot` or `game:round-started` for non-drawer clients. In production, send drawer-only private state through a separate event.

## Scaling path
1. Single API instance + PostgreSQL + Redis.
2. Multiple API instances with Socket.IO Redis adapter and sticky sessions.
3. Extract game runtime or Twitch ingestion only when load and operational needs justify it.
