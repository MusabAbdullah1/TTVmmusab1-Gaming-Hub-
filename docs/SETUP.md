# Local setup

## Requirements
- Node.js 22+
- pnpm 9+
- Docker Desktop

## Steps
1. `cp .env.example .env` (PowerShell: `Copy-Item .env.example .env`)
2. `docker compose up -d`
3. `pnpm install`
4. `pnpm db:generate`
5. `pnpm db:push`
6. `pnpm dev`

Web: http://localhost:3000  
API health: http://localhost:4000/health

## Notes
This scaffold intentionally does not include real Twitch credentials or a production OAuth flow. Do not commit `.env`.
