# MineSafe API

Mining Time Tracking and Payroll Backend API built with **NestJS**, **TypeScript**, **Prisma**, and **PostgreSQL**.

## Tech Stack
- **Runtime**: Node.js LTS
- **Framework**: NestJS (RESTful API, modular architecture)
- **ORM**: Prisma ORM
- **Database**: PostgreSQL
- **Auth & Security**: JWT (`@nestjs/jwt`, `passport-jwt`), `bcryptjs`, `helmet`, `@nestjs/throttler`, `class-validator`
- **Docs & Testing**: Swagger (`/api/docs`), Postman collection (`docs/minesafe-api.postman_collection.json`), Jest & Supertest

## Quick Start

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Update `DATABASE_URL` and `JWT_SECRET` in `.env`.

3. **Run database migrations and seed data**:
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   npx prisma db seed
   ```

4. **Start the server**:
   ```bash
   npm run start:dev
   ```
   - API base URL: `http://localhost:3000/api`
   - Swagger UI: `http://localhost:3000/api/docs`

## Seeded Accounts (Password: `MineSafe@2026!`)
| Role | Email |
|---|---|
| `ADMIN` | `admin@minesafe.local` |
| `PAYROLL_OFFICER` | `payroll.santos@minesafe.local` |
| `SUPERVISOR` | `supervisor.reyes@minesafe.local` |
| `WORKER` | `worker.delacruz@minesafe.local` |
| `WORKER` | `worker.mendoza@minesafe.local` |

## Testing
```bash
npm test          # Unit tests
npm run test:e2e  # End-to-end tests
```
