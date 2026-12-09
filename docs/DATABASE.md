# Database design notes

The Prisma schema is the initial relational model.

## Main relationships
- Tenant owns rooms, rewards and point accounts.
- User may have a Twitch identity and memberships in multiple tenants.
- GuestSession supports anonymous play; store only a hash of the bearer token.
- GameRoom belongs to one tenant and one game.
- RoomPlayer represents a room-specific participant; guest participants need not have a permanent User.
- GameRound owns guesses and round state.
- PointAccount is unique per (tenant, user); PointTransaction is an immutable ledger.

## Important implementation notes
1. Guest points need a durable identity strategy before public beta. Recommended: create a lightweight internal User record for each guest identity, with a GuestSession token hash and expiry; do not rely on a socket ID as identity.
2. Store Twitch access/refresh tokens encrypted using an application-managed key or secret manager; never store plaintext tokens.
3. Keep answer material encrypted or in Redis during active rounds. Never return answer plaintext to clients except the drawer (if game rules require it) and round-end results.
4. Use database transactions when updating PointAccount.balance and inserting PointTransaction. Enforce idempotency with `idempotencyKey`.
5. For high concurrency, consider deriving balances from ledger or periodically reconciling the cached balance against ledger totals.
6. Tenant scoping must be enforced in services and tests, not merely in frontend routing.
7. Consider adding a composite foreign key strategy or tenant-aware service checks to prevent cross-tenant references.
