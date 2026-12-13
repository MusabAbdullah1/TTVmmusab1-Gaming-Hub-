# ENGINE COMPLETE PREBUILD AUDIT
Generated: 2026-12-12 05:21:48
Read-only audit. No database migrations, seed, or source edits.


# Git Status

``text
 M .vscode/settings.json
 M apps/api/package.json
 M apps/api/src/app.module.ts
 M apps/api/src/guests/guests.service.ts
 M apps/api/src/main.ts
 M apps/api/src/users/users.controller.ts
 M apps/api/src/users/users.module.ts
 M apps/api/src/users/users.service.ts
 M apps/web/app/layout.tsx
 M apps/web/app/page.tsx
 M apps/web/package.json
 M packages/database/package.json
 D packages/database/prisma/migrations/20261209014958_init/migration.sql
 M packages/database/prisma/schema.prisma
 M pnpm-lock.yaml
?? ENGINE-COMPLETE-PREBUILD-AUDIT.md
?? ENGINE-DATABASE-REVIEW.txt
?? ENGINE-FULL-AUDIT.txt
?? ENGINE-LEGACY-DEPENDENCIES.txt
?? ENGINE-SOURCE-REVIEW.txt
?? apps/api/src/auth/
?? apps/api/src/games/
?? apps/api/src/mail/
?? apps/api/src/permissions/
?? apps/api/src/platform/
?? apps/api/src/roles/
?? apps/api/src/rooms/
?? apps/api/src/users/dto/update-profile.dto.ts
?? apps/api/tsconfig.tsbuildinfo
?? apps/api/uploads/
?? apps/web/app/forgot-password/
?? apps/web/app/login/
?? apps/web/app/play/
?? apps/web/app/profile/
?? apps/web/app/register/
?? apps/web/app/reset-password/
?? apps/web/app/verify-email/
?? packages/database/prisma/match-history-preview.sql
?? packages/database/prisma/migrations-legacy/
?? packages/database/prisma/migrations/20261211071129_enforce_match_round_result_integrity/
?? packages/database/prisma/migrations/20261211090000_baseline/
?? packages/database/prisma/migrations/20261211100000_add_match_history/
?? packages/database/prisma/schema.prisma.before-match-models.bak
?? packages/database/prisma/seed.ts
?? run-engine-audit.ps1

``


# Project Files

``text

Name                              Mode  
----                              ----  
.git                              d--h--
.vscode                           d-----
apps                              d-----
docs                              d-----
node_modules                      d-----
packages                          d-----
.env                              -a----
.env.example                      -a----
.gitignore                        -a----
docker-compose.yml                -a----
ENGINE-COMPLETE-PREBUILD-AUDIT.md -a----
ENGINE-DATABASE-REVIEW.txt        -a----
ENGINE-FULL-AUDIT.txt             -a----
ENGINE-LEGACY-DEPENDENCIES.txt    -a----
ENGINE-SOURCE-REVIEW.txt          -a----
package.json                      -a----
pnpm-lock.yaml                    -a----
pnpm-workspace.yaml               -a----
README.md                         -a----
run-engine-audit.ps1              -a----



``


# Package Scripts

``text
{
  "name": "ttvmmusab1-gaming-hub",
  "private": true,
  "packageManager": "pnpm@9.15.0",
  "scripts": {
    "dev": "pnpm --parallel --filter @hub/web --filter @hub/api dev",
    "db:generate": "pnpm --filter @hub/database db:generate",
    "db:push": "pnpm --filter @hub/database db:push",
    "db:studio": "pnpm --filter @hub/database db:studio"
  },
  "devDependencies": {
    "typescript": "^5.7.3"
  }
}

``


# Workspace Configuration

``text
packages:
  - "apps/*"
  - "packages/*"

``


# API Package

``text
{
  "name": "@hub/api",
  "private": true,
  "scripts": {
    "dev": "nest start --watch",
    "build": "nest build",
    "start": "node dist/main"
  },
  "dependencies": {
    "@hub/database": "workspace:*",
    "@nestjs/common": "^10.4.15",
    "@nestjs/core": "^10.4.15",
    "@nestjs/platform-express": "^10.4.15",
    "@nestjs/platform-socket.io": "^10.4.15",
    "@nestjs/throttler": "^6.8.0",
    "@nestjs/websockets": "^10.4.15",
    "argon2": "^0.45.2",
    "class-transformer": "^0.5.1",
    "class-validator": "^0.15.1",
    "dotenv": "^18.0.10",
    "express": "^5.3.0",
    "multer": "^2.5.0",
    "reflect-metadata": "^0.2.2",
    "resend": "^6.43.1",
    "rxjs": "^7.8.1",
    "socket.io": "^4.8.1"
  },
  "devDependencies": {
    "@nestjs/cli": "^10.4.9",
    "@types/express": "^5.0.6",
    "@types/multer": "^2.3.0",
    "@types/node": "^22.10.5",
    "ts-node": "^10.9.2",
    "typescript": "^5.7.3"
  }
}

``


# Web Package

``text
{
  "name": "@hub/web",
  "private": true,
  "scripts": {
    "dev": "next dev -p 3001",
    "build": "next build",
    "start": "next start -p 3001"
  },
  "dependencies": {
    "next": "^15.1.6",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "react-easy-crop": "^6.2.5",
    "socket.io-client": "^4.8.1"
  },
  "devDependencies": {
    "@tailwindcss/postcss": "^4.0.0",
    "@types/node": "^22.10.5",
    "@types/react": "^19.0.6",
    "postcss": "^8.5.1",
    "tailwindcss": "^4.0.0",
    "typescript": "^5.7.3"
  }
}

``


# Database Package

``text
{
  "name": "@hub/database",
  "private": true,
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    }
  },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "db:generate": "prisma generate",
    "db:push": "prisma db push",
    "db:studio": "prisma studio",
    "db:seed": "tsx prisma/seed.ts"
  },
  "dependencies": {
    "@prisma/client": "^6.2.1"
  },
  "devDependencies": {
    "prisma": "^6.2.1",
    "tsx": "^4.23.15"
  }
}

``


# Prisma Schema

``text
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum AuthProvider {
  GOOGLE
  TWITCH
  TIKTOK
  KICK
  EMAIL
}

enum VerificationStatus {
  PENDING
  VERIFIED
  EXPIRED
}

enum RoomStatus {
  LOBBY
  PLAYING
  FINISHED
  CLOSED
}

enum GamePhase {
  LOBBY
  DRAWING
  ROUND_RESULT
  FINISHED
}

enum PointReason {
  GAME_WIN
  GAME_GUESS
  GAME_DRAWER_BONUS
  DAILY_BONUS
  REWARD_REDEMPTION
  ADMIN_ADJUSTMENT
}

enum ChatSource {
  WEBSITE
  TWITCH
  SYSTEM
}

enum MatchStatus {
  CREATED
  IN_PROGRESS
  COMPLETED
  CANCELLED
  ABANDONED
}

enum ParticipantType {
  ACCOUNT
  GUEST
}

enum ParticipantStatus {
  ACTIVE
  COMPLETED
  WITHDRAWN
  DISCONNECTED
  CANCELLED
}

enum MatchRoundStatus {
  PENDING
  IN_PROGRESS
  COMPLETED
  SKIPPED
}

model User {
  id              String    @id @default(cuid())
  displayName     String
  username        String?   @unique
  email           String?   @unique
  emailVerifiedAt DateTime?
  avatarUrl       String?
  coverUrl        String?
  bio             String?   @db.VarChar(160)
  statusMessage   String?   @db.VarChar(80)
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  emailVerifications  EmailVerification[]
  authIdentities      AuthIdentity[]
  guestSessions       GuestSession[]
  authSessions        AuthSession[]
  passwordResetTokens PasswordResetToken[]
  pointAccounts       PointAccount[]
  roomPlayers         RoomPlayer[]
  matchParticipants   MatchParticipant[]
  userRoles           UserRole[]
}

model AuthSession {
  id         String    @id @default(cuid())
  userId     String
  tokenHash  String    @unique
  expiresAt  DateTime
  lastUsedAt DateTime?
  revokedAt  DateTime?
  ipAddress  String?
  userAgent  String?
  createdAt  DateTime  @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, expiresAt])
}

model AuthIdentity {
  id                String       @id @default(cuid())
  userId            String
  provider          AuthProvider
  providerAccountId String
  providerUsername  String?
  passwordHash      String?
  accessTokenEnc    String?
  refreshTokenEnc   String?
  scopes            String[]
  linkedAt          DateTime     @default(now())
  createdAt         DateTime     @default(now())
  updatedAt         DateTime     @updatedAt

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([provider, providerAccountId])
  @@index([userId])
}

model EmailVerification {
  id         String             @id @default(cuid())
  userId     String
  email      String
  tokenHash  String             @unique
  status     VerificationStatus @default(PENDING)
  expiresAt  DateTime
  verifiedAt DateTime?
  createdAt  DateTime           @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, status])
  @@index([email])
}

model PasswordResetToken {
  id        String    @id @default(cuid())
  userId    String
  tokenHash String    @unique
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime  @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, expiresAt])
}

model Role {
  id          String   @id @default(cuid())
  key         String   @unique
  name        String
  description String?
  isSystem    Boolean  @default(true)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  users       UserRole[]
  permissions RolePermission[]
}

model Permission {
  id          String   @id @default(cuid())
  key         String   @unique
  name        String
  description String?
  createdAt   DateTime @default(now())

  roles RolePermission[]
}

model UserRole {
  id         String   @id @default(cuid())
  userId     String
  roleId     String
  assignedAt DateTime @default(now())
  assignedBy String?

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  role Role @relation(fields: [roleId], references: [id], onDelete: Cascade)

  @@unique([userId, roleId])
  @@index([roleId])
}

model RolePermission {
  id           String @id @default(cuid())
  roleId       String
  permissionId String

  role       Role       @relation(fields: [roleId], references: [id], onDelete: Cascade)
  permission Permission @relation(fields: [permissionId], references: [id], onDelete: Cascade)

  @@unique([roleId, permissionId])
  @@index([permissionId])
}

model GuestSession {
  id          String   @id @default(cuid())
  tokenHash   String   @unique
  displayName String
  userId      String?
  user        User?    @relation(fields: [userId], references: [id])
  expiresAt   DateTime
  createdAt   DateTime @default(now())

  roomPlayers RoomPlayer[]
}

model Game {
  id          String   @id @default(cuid())
  key         String   @unique
  name        String
  description String?
  imageUrl    String?
  category    String?
  enabled     Boolean  @default(true)
  isFeatured  Boolean  @default(false)
  isSupported Boolean  @default(false)
  sortOrder   Int      @default(0)
  config      Json?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  rooms   GameRoom[]
  matches GameMatch[]

  @@index([enabled, sortOrder])
  @@index([category])
}

model GameRoom {
  id           String     @id @default(cuid())
  code         String     @unique
  gameId       String
  hostPlayerId String?    @unique
  status       RoomStatus @default(LOBBY)
  maxPlayers   Int        @default(12)
  settings     Json?
  createdAt    DateTime   @default(now())
  closedAt     DateTime?

  game       Game          @relation(fields: [gameId], references: [id])
  hostPlayer RoomPlayer?   @relation("RoomHost", fields: [hostPlayerId], references: [id], onDelete: SetNull)
  players    RoomPlayer[]  @relation("RoomPlayers")
  rounds     GameRound[]
  matches    GameMatch[]
  messages   ChatMessage[]

  @@index([status, createdAt])
  @@index([gameId, status])
}

model RoomPlayer {
  id          String   @id @default(cuid())
  roomId      String
  userId      String?
  guestId     String?
  displayName String
  isConnected Boolean  @default(true)
  isReady     Boolean  @default(false)
  joinedAt    DateTime @default(now())

  room       GameRoom      @relation("RoomPlayers", fields: [roomId], references: [id], onDelete: Cascade)
  user       User?         @relation(fields: [userId], references: [id], onDelete: SetNull)
  guest      GuestSession? @relation(fields: [guestId], references: [id], onDelete: SetNull)
  hostedRoom GameRoom?     @relation("RoomHost")

  @@index([roomId, isConnected])
  @@index([userId])
  @@index([guestId])
}

model GameRound {
  id             String    @id @default(cuid())
  roomId         String
  roundNumber    Int
  phase          GamePhase @default(LOBBY)
  drawerPlayerId String?
  answerHash     String?
  answerEnc      String?
  startedAt      DateTime?
  endsAt         DateTime?
  endedAt        DateTime?

  room    GameRoom @relation(fields: [roomId], references: [id], onDelete: Cascade)
  guesses Guess[]

  @@unique([roomId, roundNumber])
}

model Guess {
  id         String   @id @default(cuid())
  roundId    String
  playerId   String
  normalized String
  isCorrect  Boolean  @default(false)
  createdAt  DateTime @default(now())

  round GameRound @relation(fields: [roundId], references: [id], onDelete: Cascade)

  @@index([roundId, playerId])
}

model ChatMessage {
  id          String     @id @default(cuid())
  roomId      String
  senderId    String?
  source      ChatSource @default(WEBSITE)
  displayName String
  text        String
  createdAt   DateTime   @default(now())

  room GameRoom @relation(fields: [roomId], references: [id], onDelete: Cascade)

  @@index([roomId, createdAt])
}

model PointAccount {
  id      String @id @default(cuid())
  userId  String @unique
  balance Int    @default(0)

  user    User               @relation(fields: [userId], references: [id], onDelete: Cascade)
  entries PointTransaction[]
}

model PointTransaction {
  id             String      @id @default(cuid())
  accountId      String
  amount         Int
  reason         PointReason
  idempotencyKey String      @unique
  metadata       Json?
  createdAt      DateTime    @default(now())

  account PointAccount @relation(fields: [accountId], references: [id], onDelete: Cascade)

  @@index([accountId, createdAt])
}

model Reward {
  id          String  @id @default(cuid())
  name        String
  description String?
  cost        Int
  enabled     Boolean @default(true)

  redemptions RewardRedemption[]
}

model RewardRedemption {
  id        String   @id @default(cuid())
  rewardId  String
  userId    String
  status    String   @default("PENDING")
  createdAt DateTime @default(now())

  reward Reward @relation(fields: [rewardId], references: [id])

  @@index([userId, createdAt])
}

model TwitchEvent {
  id         String   @id @default(cuid())
  eventId    String   @unique
  eventType  String
  payload    Json
  receivedAt DateTime @default(now())
}

model SiteSetting {
  id          String   @id @default(cuid())
  key         String   @unique
  value       Json
  description String?
  isPublic    Boolean  @default(true)
  updatedById String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}

model SiteContent {
  id         String   @id @default(cuid())
  pageKey    String
  sectionKey String
  contentKey String
  locale     String   @default("ar")
  title      String?
  content    Json?
  enabled    Boolean  @default(true)
  sortOrder  Int      @default(0)
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt

  @@unique([pageKey, sectionKey, contentKey, locale])
  @@index([pageKey, enabled, sortOrder])
}

model MediaAsset {
  id           String   @id @default(cuid())
  fileName     String
  storageKey   String   @unique
  url          String
  mimeType     String
  sizeBytes    Int
  width        Int?
  height       Int?
  altText      String?
  uploadedById String?
  createdAt    DateTime @default(now())

  @@index([uploadedById, createdAt])
}

model AuditLog {
  id          String   @id @default(cuid())
  actorUserId String?
  action      String
  entityType  String
  entityId    String?
  before      Json?
  after       Json?
  metadata    Json?
  ipAddress   String?
  userAgent   String?
  createdAt   DateTime @default(now())

  @@index([actorUserId, createdAt])
  @@index([entityType, entityId])
  @@index([createdAt])
}

// Permanent match history, independent from temporary room presence.
model GameMatch {
  id            String      @id @default(cuid())
  gameId        String
  roomId        String?
  status        MatchStatus @default(CREATED)
  config        Json?
  resultSummary Json?
  createdAt     DateTime    @default(now())
  startedAt     DateTime?
  endedAt       DateTime?

  game         Game               @relation(fields: [gameId], references: [id], onDelete: Restrict)
  room         GameRoom?          @relation(fields: [roomId], references: [id], onDelete: SetNull)
  participants MatchParticipant[]
  rounds       MatchRound[]

  @@index([gameId, status, createdAt])
  @@index([status, startedAt])
  @@index([roomId, createdAt])
}

// Durable participant snapshot. Guest identity is stored independently
// from the temporary GuestSession lifecycle.
model MatchParticipant {
  id              String            @id @default(cuid())
  matchId         String
  userId          String?
  guestId         String?
  participantType ParticipantType
  status          ParticipantStatus @default(ACTIVE)
  displayName     String
  finalScore      Int               @default(0)
  placement       Int?
  joinedAt        DateTime          @default(now())
  finishedAt      DateTime?
  metadata        Json?

  match        GameMatch          @relation(fields: [matchId], references: [id], onDelete: Cascade)
  user         User?              @relation(fields: [userId], references: [id], onDelete: SetNull)
  roundResults MatchRoundResult[]

  @@unique([matchId, userId])
  @@unique([matchId, guestId])
  @@unique([id, matchId])
  @@index([userId, joinedAt])
  @@index([guestId, joinedAt])
  @@index([matchId, status])
  @@index([matchId, placement])
}

// Generic round lifecycle. Game-specific state belongs to its game module.
model MatchRound {
  id          String           @id @default(cuid())
  matchId     String
  roundNumber Int
  status      MatchRoundStatus @default(PENDING)
  startedAt   DateTime?
  endsAt      DateTime?
  endedAt     DateTime?
  metadata    Json?

  match   GameMatch          @relation(fields: [matchId], references: [id], onDelete: Cascade)
  results MatchRoundResult[]

  @@unique([matchId, roundNumber])
  @@unique([id, matchId])
  @@index([matchId, status])
}

// Generic per-player result for a single round.
model MatchRoundResult {
  id            String    @id @default(cuid())
  roundId       String
  participantId String
  matchId       String
  scoreDelta    Int       @default(0)
  placement     Int?
  isWinner      Boolean   @default(false)
  completedAt   DateTime?
  metadata      Json?

  round       MatchRound       @relation(fields: [roundId, matchId], references: [id, matchId], onDelete: Cascade)
  participant MatchParticipant @relation(fields: [participantId, matchId], references: [id, matchId], onDelete: Cascade)

  @@unique([roundId, participantId])
  @@index([participantId])
}

``


# Migration Inventory

``text

FullName                                                                                                                                  
--------                                                                                                                                  
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\migrations                                                    
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\migrations-legacy                                             
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\migrations\20261211071129_enforce_match_round_result_integrity
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\migrations\20261211090000_baseline                            
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\migrations\20261211100000_add_match_history                   
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\migrations-legacy\20261209014958_init                         



``


# Migration Status

``text
Prisma schema loaded from prisma\schema.prisma
node.exe : Error: Prisma schema validation - (get-config wasm)
At C:\Users\جنون اللعبة\AppData\Roaming\npm\pnpm.ps1:24 char:5
+     & "node$exe"  "$basedir/node_modules/pnpm/bin/pnpm.cjs" $args
+     ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: (Error: Prisma s...et-config wasm):String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
Error code: P1012
error: Environment variable not found: DATABASE_URL.
  -->  prisma\schema.prisma:7
   | 
 6 |   provider = "postgresql"
 7 |   url      = env("DATABASE_URL")
   | 

Validation Error Count: 1
[Context: getConfig]

Prisma CLI Version : 6.19.3
undefined
C:\Users\╪ش┘┘ê┘ ╪د┘┘╪╣╪ذ╪ر\Desktop\ttvmmusab1-gaming-hub\packages\database:
ظëERR_PNPM_RECURSIVE_EXEC_FIRST_FAILظë Command "prisma" not found

``


# Legacy Engine References

``text

Path                                                                                                LineNumber Line                                               
----                                                                                                ---------- ----                                               
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\app.module.ts                                4 import { GameGateway } from "./game.gateway";      
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\app.module.ts                               26   providers: [GameGateway],                        
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\game.gateway.ts                             11 export class GameGateway implements OnGatewayCon...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\games\games.module.ts                        5 import { GameEngineService } from "./engine/game...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\games\games.module.ts                       12   providers: [GameEngineService],                  
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\games\games.module.ts                       13   exports: [GameEngineService],                    
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\games\engine\game-engine.service.ts         13 export class GameEngineService {                   
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\games\engine\game-engine.service.ts        126       const round = await tx.gameRound.create({    
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\rooms\rooms.controller.ts                   14 import { GameEngineService } from "../games/engi...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\rooms\rooms.controller.ts                   21     private readonly gameEngineService: GameEngi...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\rooms\rooms.controller.ts                   94     await this.gameEngineService.validateHost(id...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\rooms\rooms.controller.ts                   96     return this.gameEngineService.startGame(code); 
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                   31 enum GamePhase {                                   
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                   47 enum ChatSource {                                  
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  101   matchParticipants   MatchParticipant[]           
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  247   matches GameMatch[]                              
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  267   rounds     GameRound[]                           
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  268   matches    GameMatch[]                           
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  295 model GameRound {                                  
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  299   phase          GamePhase @default(LOBBY)         
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  308   guesses Guess[]                                  
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  313 model Guess {                                      
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  321   round GameRound @relation(fields: [roundId], r...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  330   source      ChatSource @default(WEBSITE)         
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  456 model GameMatch {                                  
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  469   participants MatchParticipant[]                  
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  470   rounds       MatchRound[]                        
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  479 model MatchParticipant {                           
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  493   match        GameMatch          @relation(fiel...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  495   roundResults MatchRoundResult[]                  
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  507 model MatchRound {                                 
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  517   match   GameMatch          @relation(fields: [...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  518   results MatchRoundResult[]                       
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  526 model MatchRoundResult {                           
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  537   round       MatchRound       @relation(fields:...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\schema.prisma                  538   participant MatchParticipant @relation(fields:...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\seed.ts                        171       key: "draw-guess",                           
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\seed.ts                        174       name: "Draw & Guess",                        
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\seed.ts                        178       key: "draw-guess",                           
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\packages\database\prisma\seed.ts                        179       name: "Draw & Guess",                        



``


# Realtime and Security References

``text

Path                                                                                                        LineNumber Line                                       
----                                                                                                        ---------- ----                                       
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.controller.ts                             68     response.cookie("auth_session", resu...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.controller.ts                             90       .find((cookie) => cookie.startsWit...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.controller.ts                             93       ? decodeURIComponent(authCookie.sl...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.controller.ts                            110       .find((cookie) => cookie.startsWit...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.controller.ts                            113       ? decodeURIComponent(authCookie.sl...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.controller.ts                            118     response.clearCookie("auth_session", { 
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               309     await this.prisma.authSession.create({ 
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               332   async createSocialSession(userId: stri...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               350   await this.prisma.authSession.create({   
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               377       throw new UnauthorizedException("S...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               382     const session = await this.prisma.au...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               412       !session ||                          
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               413       session.revokedAt ||                 
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               414       session.expiresAt <= new Date() ||   
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               415       (!session.user.emailVerifiedAt &&    
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               416         session.user.authIdentities.leng...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               419         "Session is invalid or expired",   
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               423     await this.prisma.authSession.update({ 
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               424       where: { id: session.id },           
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               430         id: session.user.id,               
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               431         displayName: session.user.displa...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               432         username: session.user.username,   
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               433         email: session.user.email,         
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               434         avatarUrl: session.user.avatarUrl, 
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               435         coverUrl: session.user.coverUrl,   
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               436         bio: session.user.bio,             
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               437         statusMessage: session.user.stat...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               554       await tx.authSession.updateMany({    
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\auth.service.ts                               576     await this.prisma.authSession.update...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\oauth.controller.ts                            51     const token = this.getCookie(request...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\oauth.controller.ts                            54       throw new UnauthorizedException("S...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\oauth.controller.ts                           261         const sessionToken = this.getTok...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\oauth.controller.ts                           263           await this.authService.getCurr...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\oauth.controller.ts                           267             "OAuth session does not match",
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\oauth.controller.ts                           322       const session = await this.authSer...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\oauth.controller.ts                           326       response.cookie("auth_session", se...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\auth\oauth.controller.ts                           331         expires: session.expiresAt,        
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         10   UseGuards,                               
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         14 import { Throttle, ThrottlerGuard } from...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         25   @UseGuards(ThrottlerGuard)               
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         34     response.cookie("guest_session", tok...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         56       .find((cookie) => cookie.startsWit...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         58     const token = guestCookie?.slice("gu...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         61       throw new UnauthorizedException("G...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         67       response.clearCookie("guest_sessio...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         73       throw new UnauthorizedException("G...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         89       .find((cookie) => cookie.startsWit...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         91     const token = guestCookie?.slice("gu...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         94       await this.guestsService.deleteGue...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.controller.ts                         97     response.clearCookie("guest_session", {
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.module.ts                              2 import { ThrottlerModule, ThrottlerGuard...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.module.ts                              9     ThrottlerModule.forRoot([              
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.module.ts                             17   providers: [GuestsService, ThrottlerGu...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.service.ts                             8   private readonly SESSION_DURATION_DAYS...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.service.ts                            29       expiresAt.getDate() + this.SESSION...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.service.ts                            32     const guest = await this.prisma.gues...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.service.ts                            56     const guest = await this.prisma.gues...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.service.ts                            75       await this.prisma.guestSession.del...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.service.ts                            86     async deleteGuestSession(token: stri...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\guests\guests.service.ts                            89     await this.prisma.guestSession.delet...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\platform\players\player-identity.service.ts         59     const authToken = this.getCookie(coo...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\platform\players\player-identity.service.ts         80     const guestToken = this.getCookie(co...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\platform\players\player-identity.service.ts         95     throw new UnauthorizedException("Pla...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\users\users.controller.ts                           39       .find((cookie) => cookie.startsWit...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\users\users.controller.ts                           42       throw new UnauthorizedException("S...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\users\users.controller.ts                           46       authCookie.slice("auth_session=".l...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\game.gateway.ts                                      2   ConnectedSocket, MessageBody, OnGatewa...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\game.gateway.ts                                      3   SubscribeMessage, WebSocketGateway, We...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\game.gateway.ts                                     10 @WebSocketGateway({ cors: { origin: proc...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\game.gateway.ts                                     20   @SubscribeMessage("room:join")           
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\game.gateway.ts                                     21   joinRoom(@ConnectedSocket() client: So...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\game.gateway.ts                                     22     // TODO: validate guest session, roo...
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\game.gateway.ts                                     37   @SubscribeMessage("game:draw")           
C:\Users\جنون اللعبة\Desktop\ttvmmusab1-gaming-hub\apps\api\src\game.gateway.ts                                     38   draw(@ConnectedSocket() client: Socket...



``


# Test Inventory

``text
(No output)
``


# TypeScript API Build

``text

> @hub/api@ build C:\Users\╪ش┘┘ê┘ ╪د┘┘╪╣╪ذ╪ر\Desktop\ttvmmusab1-gaming-hub\apps\api
> nest build


``


# Web Build

``text

> @hub/web@ build C:\Users\╪ش┘┘ê┘ ╪د┘┘╪╣╪ذ╪ر\Desktop\ttvmmusab1-gaming-hub\apps\web
> next build

   ظû▓ Next.js 15.5.29
   - Environments: .env.local

   Creating an optimized production build ...
 ظ£ô Compiled successfully in 989ms
   Linting and checking validity of types ...
   Collecting page data ...
   Generating static pages (0/11) ...
   Generating static pages (2/11) 
   Generating static pages (5/11) 
   Generating static pages (8/11) 
 ظ£ô Generating static pages (11/11)
   Finalizing page optimization ...
   Collecting build traces ...

Route (app)                                 Size  First Load JS
ظ¤î ظùï /                                    4.03 kB         107 kB
ظ¤£ ظùï /_not-found                            991 B         104 kB
ظ¤£ ظùï /forgot-password                     1.83 kB         105 kB
ظ¤£ ظùï /login                               2.12 kB         105 kB
ظ¤£ ظùï /play                                3.54 kB         106 kB
ظ¤£ ╞ْ /play/rooms/[code]                   3.39 kB         106 kB
ظ¤£ ظùï /profile                             15.9 kB         119 kB
ظ¤£ ظùï /register                            2.56 kB         105 kB
ظ¤£ ظùï /reset-password                      1.99 kB         105 kB
ظ¤¤ ظùï /verify-email                        1.08 kB         104 kB
+ First Load JS shared by all             103 kB
  ظ¤£ chunks/399-5fccd7294abdcb5a.js       46.6 kB
  ظ¤£ chunks/4bb423f9-ac68d612ccf6f8ab.js  54.2 kB
  ظ¤¤ other shared chunks (total)             2 kB


ظùï  (Static)   prerendered as static content
╞ْ  (Dynamic)  server-rendered on demand


``


# Prisma Schema Validation

``text
Prisma schema loaded from prisma\schema.prisma
node.exe : Error: Prisma schema validation - (get-config wasm)
At C:\Users\جنون اللعبة\AppData\Roaming\npm\pnpm.ps1:24 char:5
+     & "node$exe"  "$basedir/node_modules/pnpm/bin/pnpm.cjs" $args
+     ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: (Error: Prisma s...et-config wasm):String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
Error code: P1012
error: Environment variable not found: DATABASE_URL.
  -->  prisma\schema.prisma:7
   | 
 6 |   provider = "postgresql"
 7 |   url      = env("DATABASE_URL")
   | 

Validation Error Count: 1
[Context: getConfig]

Prisma CLI Version : 6.19.3
undefined
C:\Users\╪ش┘┘ê┘ ╪د┘┘╪╣╪ذ╪ر\Desktop\ttvmmusab1-gaming-hub\packages\database:
ظëERR_PNPM_RECURSIVE_EXEC_FIRST_FAILظë Command "prisma" not found

``


# Audit Notes

- This report collects command output; it is not an automatic architectural approval.
- Review every FAIL, WARNING, and BLOCKED result.
- No seed or migration was executed.
- No database reset or schema push was executed.
- Build commands may create or update generated build artifacts.
- Inspect Git status after the audit to identify generated changes.
