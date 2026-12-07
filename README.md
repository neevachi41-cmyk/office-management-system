# OMS — Role-Based Hierarchical Task Management System

Production-ready full-stack Task Management System with a 3-tier company hierarchy (**Admin → Employee → Intern**), Google Drive task briefs & submissions, live Socket.IO tracking, BullMQ scheduler & multi-channel notifications (In-App, Email, WhatsApp, Push), React Web App, and React Native Expo Mobile App.

## Monorepo Structure

```text
├── apps/
│   ├── api/                 # NestJS REST API (/api/v1), Swagger (/api/docs), Socket.IO, BullMQ
│   ├── web/                 # React + Vite + TypeScript + Tailwind CSS Web App
│   └── mobile/              # React Native + Expo + TypeScript + NativeWind Mobile App
├── packages/
│   └── shared/              # Shared TypeScript DTOs, Zod schemas, transition rules, OmsApiClient
├── deploy/
│   ├── nginx/               # Reverse proxy & SPA configs
│   └── mock-whatsapp/       # Local development WhatsApp Cloud API mock
├── docs/
│   └── ARCHITECTURE.md      # System Architecture, ER Diagram, Mobile EAS Store Guide
├── docker-compose.yml       # Postgres, Redis, Mock WhatsApp, API, Web, Nginx
└── .github/workflows/ci.yml # CI pipeline (Prisma validate, typecheck, test, build)
```

## Demo Accounts (Seeded)

All seeded accounts share the password: **`Password123!`**

| Role | Name | Email |
| :--- | :--- | :--- |
| **Admin** | Aarav Mehta | `admin@oms.company` |
| **Employee** | Priya Sharma | `priya.sharma@oms.company` |
| **Employee** | Rohan Verma | `rohan.verma@oms.company` |
| **Employee** | Neha Kapoor | `neha.kapoor@oms.company` |
| **Intern** | Kabir Joshi (under Priya) | `kabir.intern@oms.company` |
| **Intern** | Ananya Nair (under Priya) | `ananya.intern@oms.company` |
| **Intern** | Dev Patel (under Rohan) | `dev.intern@oms.company` |
| **Intern** | Meera Iyer (under Rohan) | `meera.intern@oms.company` |
| **Intern** | Siddharth Rao (under Neha) | `siddharth.intern@oms.company` |

Seed data includes **1 Admin, 3 Employees, 5 Interns, and 30 sample tasks** spanning 3 months.

## Quick Start (Local Development)

1. Copy `.env.example` to `.env` and set `DATABASE_URL`, `REDIS_URL`, and JWT secrets.
2. Install dependencies:
   ```bash
   pnpm install
   ```
3. Generate Prisma client, apply migrations, and seed demo data:
   ```bash
   pnpm db:generate
   pnpm db:migrate
   pnpm db:seed
   ```
4. Start all apps in dev mode (or individually):
   ```bash
   pnpm --filter @oms/shared build
   pnpm --filter @oms/api dev
   pnpm --filter @oms/web dev
   ```
   - API: `http://localhost:4000/api/v1`
   - Swagger Docs: `http://localhost:4000/api/docs`
   - Web App: `http://localhost:5173`
   - Mobile App: `pnpm --filter @oms/mobile start`

## Docker Deployment

```bash
cp .env.example .env
docker compose up --build -d
docker compose exec api pnpm --filter @oms/api db:seed
```
Access the unified Nginx gateway on `http://localhost`.

## Verification Commands

```bash
pnpm typecheck
pnpm test
pnpm build
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the System Architecture diagram, ER diagram, and Expo EAS mobile store publishing instructions.
