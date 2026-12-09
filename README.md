# TTVmmusab1 Gaming Hub

Multi-tenant browser gaming platform for streamers and their communities.
MVP game: Draw & Guess.

## Stack
- Web: Next.js (App Router) + TypeScript + Tailwind CSS
- API: NestJS + Socket.IO
- Data: PostgreSQL + Prisma
- Ephemeral state / rate limits: Redis (planned for MVP deployment)
- Game rendering: HTML Canvas (MVP); Phaser can be introduced for later games
- Twitch: OAuth + EventSub (integration phase)

## Repository layout
- `apps/web`: player-facing website
- `apps/api`: REST API and real-time gateway
- `packages/database`: Prisma schema
- `docs`: PRD, architecture, setup and data model

## Prerequisites
Node.js 22+, pnpm 9+, Docker Desktop.

## First setup
1. Copy `.env.example` to `.env` and fill local secrets.
2. Start PostgreSQL and Redis: `docker compose up -d`.
3. Install dependencies: `pnpm install`.
4. Generate Prisma client: `pnpm db:generate`.
5. Apply schema: `pnpm db:push`.
6. Start apps: `pnpm dev`.

The scaffold is an architectural starting point, not a production-ready service.
Authentication, Twitch verification, moderation, persistent game recovery, and deployment hardening must be completed before public launch.
