# Ilm AI — Session Demo Edition

A personal learning materials manager: authentication, file upload,
Stripe-billed subscriptions, and a Telegram reminder bot. This is the
non-AI core of the Ilm AI capstone project.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript 6 · Tailwind CSS 4 ·
PostgreSQL 18 · Drizzle ORM · Auth.js v5 · AWS SDK v3 (S3 / MinIO) ·
Stripe · grammY (Telegram) · node-cron · pnpm.

## Getting started

```bash
pnpm install
cp .env.example .env          # fill in secrets
docker compose -f docker/docker-compose.yml up -d   # postgres + minio
pnpm dev
```

## Scripts

| Command          | Purpose                     |
| ---------------- | --------------------------- |
| `pnpm dev`       | Run the dev server          |
| `pnpm build`     | Production build            |
| `pnpm typecheck` | TypeScript check (no emit)  |
| `pnpm lint`      | ESLint                      |
| `pnpm test:unit` | Vitest unit tests           |
| `pnpm test:e2e`  | Playwright end-to-end tests |

## How we work

This repo uses **Claude Code** primitives (`.claude/`) as the verification
layer: reviewer sub-agents (`.claude/agents/`), guardrail hooks
(`.claude/hooks/`), and project skills (`.claude/skills/`).

- Agent & contributor guidance: `AGENTS.md`
- Conventions enforced by the harness: see `AGENTS.md` and
  `.claude/hooks/guard-sensitive.js`
