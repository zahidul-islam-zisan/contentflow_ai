# ContentFlow AI — Backend Foundation

Modular-monolith backend foundation for **ContentFlow AI** built with **NestJS**, **PostgreSQL**, and **Prisma 7**.

## Tech Stack

- **Runtime / Language:** Node.js, TypeScript (ESM / `nodenext`)
- **Framework:** NestJS v12 (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`)
- **Database & ORM:** PostgreSQL + Prisma `7.10.1` (`@prisma/adapter-pg` + `pg`)
- **Authentication:** JWT Access Tokens (`@nestjs/jwt` + `passport-jwt`), rotating HttpOnly refresh cookies stored as Argon2id hashes (`RefreshSession`)
- **Password Hashing:** Argon2id (`argon2`)
- **Validation & Docs:** `class-validator`, `class-transformer`, Swagger (`@nestjs/swagger`)
- **Rate Limiting:** `@nestjs/throttler`
- **Testing:** Vitest + Supertest

## Project Structure

```text
contentflow_backend/
├── prisma/
│   ├── schema.prisma          # 21 domain tables across auth, content, publishing, inbox, RAG, AI telemetry & webhooks
│   ├── migrations/            # Versioned PostgreSQL migrations + DB CHECK/unique constraints + pg_trgm
│   └── seed.ts                # Single-admin Argon2id CLI seed, workspace defaults & opt-in sample data
├── prisma7.config.ts          # Prisma 7 CLI & datasource configuration
├── src/
│   ├── main.ts                # Application bootstrap
│   ├── app.setup.ts           # Prefix, CORS, validation, exception filter, Swagger, security headers
│   ├── app.module.ts          # Root module & global JwtAuthGuard
│   ├── config/                # Validated configuration & env schema
│   ├── common/                # Decorators, DTOs, filters, AES-256-GCM encryption & validators
│   ├── database/              # Global DatabaseModule & PrismaService
│   ├── integrations/          # Reserved for external adapters (Gemini, Meta, WordPress, etc.)
│   └── modules/
│       ├── auth/              # Single-admin login, refresh rotation, logout, /me
│       ├── users/             # User queries & /users/me profile
│       ├── health/            # /api/v1/health endpoint
│       ├── content/           # Core Content CRUD, versions, variants & media links
│       └── media/             # MediaAsset metadata & ContentMedia associations
├── test/                      # Supertest HTTP & real PostgreSQL integration/E2E suites
└── .env.example
```

## Setup & Local Development

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Generate two distinct cryptographic secrets for `JWT_ACCESS_SECRET` and `REFRESH_TOKEN_SECRET` (minimum 32 characters, must not be identical), plus a 64-character hex `TOKEN_ENCRYPTION_KEY` for AES-256-GCM credential sealing:

```bash
node -e "console.log('JWT:', require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log('ENC:', require('crypto').randomBytes(32).toString('hex'))"
```

Set `DATABASE_URL` to your PostgreSQL database, for example:

```text
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/contentflow?schema=public
```

### 3. Generate Prisma Client & deploy database migrations

```bash
npm run prisma:generate
npm run prisma:deploy
```

### 4. Provision the single administrator & defaults

Never hardcode credentials in source control. Provision the single workspace administrator using environment variables or interactive CLI prompt:

```bash
# Non-interactive (PowerShell example):
$env:ADMIN_EMAIL="admin@dailyhorizon.news"; $env:ADMIN_PASSWORD="your-strong-password"; npm run admin:provision

# Ensure default workspace preferences for an existing administrator without changing password:
npm run admin:provision -- --ensure-defaults

# Optional development-only sample records across all modules (idempotent):
npm run admin:provision -- --with-sample-data
```

### 5. Run the server

```bash
npm run start:dev
```

- **Versioned API base:** `http://localhost:3000/api/v1`
- **Swagger UI:** `http://localhost:3000/api/docs`
- **Health check:** `GET http://localhost:3000/api/v1/health`

## Key API Endpoints

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | App & PostgreSQL health check (`200` / `503`) |
| `POST` | `/api/v1/auth/login` | Public (throttled 5/min) | Login with email & password; sets `cf_refresh_token` HttpOnly cookie |
| `POST` | `/api/v1/auth/refresh` | Public (cookie, 15/min) | Rotates refresh token (with reuse detection) and returns new access JWT |
| `POST` | `/api/v1/auth/logout` | Public (cookie) | Revokes active refresh session and clears cookie |
| `GET` | `/api/v1/auth/me` | Bearer JWT | Returns current authenticated administrator |
| `GET` | `/api/v1/users/me` | Bearer JWT | Returns administrator profile |

## Testing & Verification

```bash
npm run typecheck    # Strict TypeScript check
npm run build        # NestJS production build
npm test             # Unit tests (Vitest)
npm run test:e2e     # E2E HTTP & PostgreSQL integration tests (auto-uses isolated contentflow_test DB or TEST_DATABASE_URL)
```

> **Note:** `oxlint` (`npm run lint`) requires executing native `.node` binaries which may be blocked if Windows Application Control is enabled. Use `npm run typecheck` and `npm run format` in that environment.
